import React, { useState, useMemo } from 'react';
import {
  Product,
  SaleRecord,
  StoreSettings,
  UserAccount,
  UserSession,
  CashRegisterShift,
  CashOutMovement,
  StoreExpenseRecord,
  ExpenseCategory,
  CreditPaymentAbone,
  CreditSettlementInfo,
  POSFinanceStoreData,
  CreditAccountControlMeta,
  CreditCollectionNoticeLog,
  RouteCollectorAlert,
  RouteCollectorGlobalConfig,
  LoyaltyCustomerProfile,
  LoyaltyProgramConfig,
  LoyaltyTransactionLog,
  CreditContractData,
  isStoreCreditContractEnabled,
  isCollaboratorRouteCollector,
  doesCreditAccountBelongToCollector,
  normalizeCollectorIdentifier,
} from '../types';
import {
  Wallet,
  DollarSign,
  Plus,
  Trash2,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Lock,
  Unlock,
  ArrowDownRight,
  ArrowUpRight,
  Users,
  Search,
  Calendar,
  Receipt,
  TrendingUp,
  CreditCard,
  Building,
  FileText,
  X,
  Download,
  Phone,
  User,
  Bell,
  Pencil,
  MessageSquare,
  Award,
  Gift,
  Star,
  Sparkles,
  Settings,
  History,
  MapPin,
  Navigation,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';
import { getAuthHeaders, verifyAdminPinViaFirestore } from '../firebase/firestoreService';
import { WhatsAppIcon } from './SalesView';
import { PrintFormatModal } from './PrintFormatModal';
import { CreditContractModal } from './CreditContractModal';
import {
  CustomerGpsLocationModal,
  captureDeviceGpsLocation,
  reverseGeocodeCoordinates,
} from './CustomerGpsLocationModal';
import { CreditCustomersMapPanel } from './CreditCustomersMapPanel';
import {
  buildShiftArqueoHtml,
  downloadShiftArqueoPdf,
  buildCreditStatementHtml,
  downloadCreditStatementPdf,
  buildCreditCancelledInvoiceHtml,
  downloadCreditCancelledInvoicePdf,
  getCreditCancellationDateLabel,
  buildCreditPortfolioReportHtml,
  downloadCreditPortfolioReportPdf,
  buildIncomeStatementHtml,
  downloadIncomeStatementPdf,
} from '../utils/printPdfService';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Alquiler',
  'Energía / Servicios',
  'Pago de Personal',
  'Bolsas / Empaque',
  'Transporte / Envíos',
  'Publicidad',
  'Mantenimiento',
  'Otros',
];

interface POSFinanceTabsProps {
  mode: 'cash-register' | 'credits' | 'expenses' | 'loyalty';
  inventory: Product[];
  sales: SaleRecord[];
  storeSettings: StoreSettings;
  userSession?: UserSession | null;
  users?: UserAccount[];
  posFinanceData: POSFinanceStoreData;
  onSavePOSFinanceData: (updated: POSFinanceStoreData) => Promise<void>;
  onRecordCreditPayment: (sale: SaleRecord, abone: CreditPaymentAbone) => Promise<SaleRecord>;
  onRecordSale?: (saleData: Omit<SaleRecord, 'id'>) => Promise<SaleRecord | void>;
  onUpdateSale?: (originalSale: SaleRecord, updatedSale: SaleRecord) => Promise<void>;
  onDeleteSale?: (sale: SaleRecord) => Promise<void>;
  onSaveProduct?: (product: Product, oldCode?: string) => Promise<void>;
  onSaveUser?: (user: UserAccount) => Promise<void>;
  onViewSaleTicket: (sale: SaleRecord) => void;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const POSFinanceTabs: React.FC<POSFinanceTabsProps> = ({
  mode,
  inventory,
  sales,
  storeSettings,
  userSession,
  users = [],
  posFinanceData,
  onSavePOSFinanceData,
  onRecordCreditPayment,
  onRecordSale,
  onUpdateSale,
  onDeleteSale,
  onSaveProduct,
  onSaveUser,
  onViewSaleTicket,
  showToast,
}) => {
  const currentUserName = userSession?.userName || 'Administrador';
  const isAdminSession = !userSession || userSession.role === 'admin';
  const allShifts = posFinanceData.shifts || [];
  const shifts = useMemo(() => {
    if (isAdminSession) return allShifts;
    const uname = currentUserName.trim().toLowerCase();
    const loginName = (userSession?.username || '').trim().toLowerCase().replace(/^@+/, '');
    return allShifts.filter((sh) => {
      const opened = (sh.openedBy || '').trim().toLowerCase().replace(/^@+/, '');
      return opened === uname || (Boolean(loginName) && opened === loginName);
    });
  }, [allShifts, isAdminSession, currentUserName, userSession?.username]);
  const expenses = posFinanceData.expenses || [];
  const activeShift = useMemo(() => shifts.find((s) => s.status === 'open') || null, [shifts]);

  // ==================== 1. CASH REGISTER / ARQUEO STATE ====================
  const [openingCashInput, setOpeningCashInput] = useState<string>('');
  const [cashOutAmount, setCashOutAmount] = useState<string>('');
  const [cashOutReason, setCashOutReason] = useState<string>('');
  const [cashOutCategory, setCashOutCategory] = useState<ExpenseCategory>('Otros');
  const [alsoRecordInExpenses, setAlsoRecordInExpenses] = useState<boolean>(true);
  const [countedCashInput, setCountedCashInput] = useState<string>('');
  const [closingNotes, setClosingNotes] = useState<string>('');
  const [isSavingShift, setIsSavingShift] = useState<boolean>(false);

  // Print & PDF Modal States
  const [shiftForPrintModal, setShiftForPrintModal] = useState<CashRegisterShift | null>(null);
  const [creditSaleForPrintModal, setCreditSaleForPrintModal] = useState<SaleRecord | null>(null);
  const [cancelledInvoiceSaleForModal, setCancelledInvoiceSaleForModal] = useState<SaleRecord | null>(null);
  const [showCancelledSectionExpanded, setShowCancelledSectionExpanded] = useState<boolean>(true);
  const [showCreditPortfolioPrintModal, setShowCreditPortfolioPrintModal] = useState<boolean>(false);
  const [showIncomeStatementPrintModal, setShowIncomeStatementPrintModal] = useState<boolean>(false);

  // Live metrics for the currently open shift
  const activeShiftMetrics = useMemo(() => {
    if (!activeShift) {
      return {
        cashSales: 0,
        transferSales: 0,
        cardSales: 0,
        creditSales: 0,
        creditAbonosCash: 0,
        cashOutTotal: 0,
        expectedCash: 0,
        salesCount: 0,
      };
    }

    let cashSales = 0;
    let transferSales = 0;
    let cardSales = 0;
    let creditSales = 0;
    let creditAbonosCash = 0;
    let salesCount = 0;

    sales.forEach((s) => {
      if (s.status !== 'completed') return;

      // Sales created during this shift (exclude pre-app historical accounts)
      if (!s.isHistoricalPreApp && s.timestamp >= activeShift.openedAt) {
        salesCount += 1;
        if (s.paymentMethod === 'cash') {
          cashSales += Number(s.total) || 0;
        } else if (s.paymentMethod === 'transfer') {
          transferSales += Number(s.total) || 0;
        } else if (s.paymentMethod === 'card') {
          cardSales += Number(s.total) || 0;
        } else if (s.paymentMethod === 'credit') {
          creditSales += Number(s.total) || 0;
          // Initial deposit paid at checkout on credit sale
          const initAbonos = Array.isArray(s.creditPayments) ? s.creditPayments : [];
          if (initAbonos.length === 0 && (Number(s.amountPaid) || 0) > 0) {
            cashSales += Number(s.amountPaid) || 0;
          }
        }
      }

      // Credit abonos received in cash during this shift (exclude pre-app historical abonos)
      if (Array.isArray(s.creditPayments)) {
        s.creditPayments.forEach((cp) => {
          if (!cp.isHistoricalPreApp && cp.timestamp >= activeShift.openedAt && cp.paymentMethod === 'cash') {
            creditAbonosCash += Number(cp.amount) || 0;
          }
        });
      }
    });

    const cashOutTotal = (activeShift.cashMovements || []).reduce(
      (sum, m) => sum + (Number(m.amount) || 0),
      0
    );

    const expectedCash =
      (Number(activeShift.openingCash) || 0) + cashSales + creditAbonosCash - cashOutTotal;

    return {
      cashSales,
      transferSales,
      cardSales,
      creditSales,
      creditAbonosCash,
      cashOutTotal,
      expectedCash,
      salesCount,
    };
  }, [activeShift, sales]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const openAmt = Math.max(0, parseFloat(openingCashInput) || 0);
    setIsSavingShift(true);
    try {
      const now = new Date();
      const newShift: CashRegisterShift = {
        id: `shift_${Date.now()}`,
        companyId: posFinanceData.companyId,
        status: 'open',
        openedAt: now.getTime(),
        openedDate: now.toLocaleString('es-HN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        openedBy: currentUserName,
        openingCash: openAmt,
        cashMovements: [],
      };
      await onSavePOSFinanceData({
        ...posFinanceData,
        shifts: [newShift, ...allShifts],
        updatedAt: Date.now(),
      });
      setOpeningCashInput('');
      showToast(`Caja abierta con efectivo inicial de L. ${openAmt.toFixed(2)}`, 'success');
    } finally {
      setIsSavingShift(false);
    }
  };

  const handleAddCashOutMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    const amt = parseFloat(cashOutAmount) || 0;
    if (amt <= 0) {
      showToast('Ingresa un monto válido para la salida de efectivo', 'warning');
      return;
    }
    if (!cashOutReason.trim()) {
      showToast('Describe el motivo de la salida de efectivo', 'warning');
      return;
    }

    setIsSavingShift(true);
    try {
      const now = new Date();
      const newMov: CashOutMovement = {
        id: `mov_${Date.now()}`,
        amount: amt,
        reason: cashOutReason.trim(),
        category: cashOutCategory,
        timestamp: now.getTime(),
        dateFormatted: now.toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' }),
        user: currentUserName,
      };

      const updatedShifts = allShifts.map((s) =>
        s.id === activeShift.id
          ? { ...s, cashMovements: [newMov, ...(s.cashMovements || [])] }
          : s
      );

      let updatedExpenses = expenses;
      if (alsoRecordInExpenses) {
        const expRecord: StoreExpenseRecord = {
          id: `exp_${Date.now()}`,
          companyId: posFinanceData.companyId,
          date: now.toISOString().slice(0, 10),
          timestamp: now.getTime(),
          category: cashOutCategory,
          description: `${cashOutReason.trim()} (Salida de Caja)`,
          amount: amt,
          paymentMethod: 'cash',
          registeredBy: currentUserName,
          fromCashDrawer: true,
        };
        updatedExpenses = [expRecord, ...expenses];
      }

      await onSavePOSFinanceData({
        ...posFinanceData,
        shifts: updatedShifts,
        expenses: updatedExpenses,
        updatedAt: Date.now(),
      });

      setCashOutAmount('');
      setCashOutReason('');
      showToast(
        alsoRecordInExpenses
          ? `Salida de L. ${amt.toFixed(2)} registrada en Caja y en Gastos Operativos`
          : `Salida de caja de L. ${amt.toFixed(2)} registrada`,
        'success'
      );
    } finally {
      setIsSavingShift(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    if (countedCashInput.trim() === '') {
      showToast('Ingresa el efectivo físico contado en la gaveta al cerrar', 'warning');
      return;
    }
    const counted = Math.max(0, parseFloat(countedCashInput) || 0);
    const diff = Number((counted - activeShiftMetrics.expectedCash).toFixed(2));

    setIsSavingShift(true);
    try {
      const now = new Date();
      const closedShift: CashRegisterShift = {
        ...activeShift,
        status: 'closed',
        closedAt: now.getTime(),
        closedDate: now.toLocaleString('es-HN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        closedBy: currentUserName,
        cashSalesTotal: activeShiftMetrics.cashSales,
        transferSalesTotal: activeShiftMetrics.transferSales,
        cardSalesTotal: activeShiftMetrics.cardSales,
        creditSalesTotal: activeShiftMetrics.creditSales,
        creditAbonosCashTotal: activeShiftMetrics.creditAbonosCash,
        cashOutTotal: activeShiftMetrics.cashOutTotal,
        expectedCashInDrawer: activeShiftMetrics.expectedCash,
        countedPhysicalCash: counted,
        difference: diff,
        notes: closingNotes.trim(),
      };

      const updatedShifts = allShifts.map((s) => (s.id === activeShift.id ? closedShift : s));
      await onSavePOSFinanceData({
        ...posFinanceData,
        shifts: updatedShifts,
        updatedAt: Date.now(),
      });

      setCountedCashInput('');
      setClosingNotes('');
      showToast('Turno cerrado y arqueo de caja guardado exitosamente', 'success');
    } finally {
      setIsSavingShift(false);
    }
  };

  const handlePrintShiftReport = (shift: CashRegisterShift) => {
    setShiftForPrintModal(shift);
  };

  // ==================== 2. CREDIT ACCOUNTS / CARTERA STATE ====================
  const [creditSearch, setCreditSearch] = useState<string>('');
  const [creditFilter, setCreditFilter] = useState<
    'pending' | 'alerts' | 'profit_zone' | 'recovering_cost' | 'paid' | 'all'
  >('pending');
  const [openAlertsBanner, setOpenAlertsBanner] = useState<boolean>(true);
  const [openCreditCardsAccordion, setOpenCreditCardsAccordion] = useState<Record<string, { costProfit?: boolean; scheduleNotices?: boolean; itemsList?: boolean; abonosList?: boolean }>>({});
  const [selectedSaleForAbone, setSelectedSaleForAbone] = useState<SaleRecord | null>(null);
  const [aboneAmount, setAboneAmount] = useState<string>('');
  const [aboneMethod, setAboneMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [aboneNotes, setAboneNotes] = useState<string>('');
  const [aboneNextDate, setAboneNextDate] = useState<string>('');
  const [aboneIsHistorical, setAboneIsHistorical] = useState<boolean>(false);
  const [aboneCustomDate, setAboneCustomDate] = useState<string>('');
  const [isSubmittingAbone, setIsSubmittingAbone] = useState<boolean>(false);

  // Control de Costo, Alerta de Cobro y Registro de Avisos Modal State
  const [selectedSaleForControl, setSelectedSaleForControl] = useState<SaleRecord | null>(null);
  const [selectedSaleForContract, setSelectedSaleForContract] = useState<SaleRecord | null>(null);
  const [ctrlCustomCost, setCtrlCustomCost] = useState<string>('');
  const [ctrlItemName, setCtrlItemName] = useState<string>('');
  const [ctrlItemCode, setCtrlItemCode] = useState<string>('');
  const [ctrlLinkedProductId, setCtrlLinkedProductId] = useState<string>('');
  const [ctrlProductSearch, setCtrlProductSearch] = useState<string>('');
  const [ctrlCreditSalePrice, setCtrlCreditSalePrice] = useState<string>('');
  const [ctrlLeavePricingPending, setCtrlLeavePricingPending] = useState<boolean>(false);
  const [ctrlAlsoSaveToInventory, setCtrlAlsoSaveToInventory] = useState<boolean>(false);
  const [ctrlNextPaymentDate, setCtrlNextPaymentDate] = useState<string>('');
  const [ctrlFrequency, setCtrlFrequency] = useState<
    'weekly' | 'biweekly' | 'monthly' | 'daily' | 'custom'
  >('biweekly');
  const [ctrlInstallmentAmount, setCtrlInstallmentAmount] = useState<string>('');
  const [ctrlNotes, setCtrlNotes] = useState<string>('');
  const [ctrlAssignedCollectorUsername, setCtrlAssignedCollectorUsername] = useState<string>('');
  const [ctrlCustomerAddressOrRoute, setCtrlCustomerAddressOrRoute] = useState<string>('');
  const [manualNoticeChannel, setManualNoticeChannel] = useState<'call' | 'in_person'>('call');
  const [manualNoticeNote, setManualNoticeNote] = useState<string>('');
  const [isSavingControl, setIsSavingControl] = useState<boolean>(false);

  // ==================== COBRADOR DE RUTA & ADMIN CONFIG / ALERTS STATE ====================
  const matchedCollaborator = useMemo(() => {
    if (isAdminSession || !userSession) return undefined;
    return users.find(
      (u) =>
        u.id === userSession.userId ||
        u.username.trim().toLowerCase() === (userSession.username || '').trim().toLowerCase()
    );
  }, [isAdminSession, userSession, users]);

  const canViewCostsAndProfits =
    isAdminSession ||
    Boolean(
      matchedCollaborator?.salesPermissions?.canViewCostsAndProfits ??
        userSession?.salesPermissions?.canViewCostsAndProfits
    );

  const routeCollectorConfig = useMemo<RouteCollectorGlobalConfig>(() => {
    const raw = posFinanceData.routeCollectorConfig;
    return {
      autoCalculateNextDateOnAbone: raw?.autoCalculateNextDateOnAbone !== false,
      defaultPaymentFrequency: raw?.defaultPaymentFrequency || 'weekly',
      upcomingAlertDays: Math.max(1, Math.min(15, Number(raw?.upcomingAlertDays) || 3)),
      notifyAdminOnEveryAbone: raw?.notifyAdminOnEveryAbone !== false,
      notifyAdminOnReschedule: raw?.notifyAdminOnReschedule !== false,
      enabledCollectorUsernames: Array.isArray(raw?.enabledCollectorUsernames)
        ? raw.enabledCollectorUsernames
        : [],
    };
  }, [posFinanceData.routeCollectorConfig]);

  const routeCollectorAlerts = useMemo<RouteCollectorAlert[]>(() => {
    return Array.isArray(posFinanceData.routeCollectorAlerts)
      ? posFinanceData.routeCollectorAlerts
      : [];
  }, [posFinanceData.routeCollectorAlerts]);

  const unreadCollectorAlertsCount = useMemo(
    () => routeCollectorAlerts.filter((a) => a.status === 'unread').length,
    [routeCollectorAlerts]
  );

  const isCurrentUserRouteCollector = useMemo(() => {
    return isCollaboratorRouteCollector(userSession, users, posFinanceData);
  }, [userSession, users, posFinanceData]);

  // Collaborator users list (for assigning route collectors)
  const collaboratorUsers = useMemo(
    () => users.filter((u) => u.role === 'collaborator' && u.isActive !== false),
    [users]
  );

  const activeRouteCollectors = useMemo(
    () =>
      collaboratorUsers.filter((u) => {
        const cleanUname = normalizeCollectorIdentifier(u.username);
        const cleanName = normalizeCollectorIdentifier(u.name);
        const inEnabled = (routeCollectorConfig.enabledCollectorUsernames || []).some((raw) => {
          const norm = normalizeCollectorIdentifier(raw);
          return norm === cleanUname || norm === cleanName;
        });
        const hasAssignedAccount = Object.values(posFinanceData.creditAccountControls || {}).some(
          (meta) => doesCreditAccountBelongToCollector(meta, null, u)
        );
        return Boolean(u.salesPermissions?.isRouteCollector || inEnabled || hasAssignedAccount);
      }),
    [collaboratorUsers, routeCollectorConfig.enabledCollectorUsernames, posFinanceData.creditAccountControls]
  );

  // Admin can toggle between 'admin_full' and 'route_collector_view' or filter by collector
  const [adminCreditsViewMode, setAdminCreditsViewMode] = useState<'admin_full' | 'route_panel'>(
    'admin_full'
  );
  const [selectedCollectorFilter, setSelectedCollectorFilter] = useState<string>('all');
  const [showAdminCollectorConfigModal, setShowAdminCollectorConfigModal] =
    useState<boolean>(false);
  const [showAdminAlertsModal, setShowAdminAlertsModal] = useState<boolean>(false);

  // Quick Schedule Next Collection Date Modal (for Route Collector / Admin)
  const [selectedSaleForQuickSchedule, setSelectedSaleForQuickSchedule] =
    useState<SaleRecord | null>(null);
  const [quickScheduleDate, setQuickScheduleDate] = useState<string>('');
  const [quickScheduleFrequency, setQuickScheduleFrequency] = useState<
    'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom'
  >('weekly');
  const [quickScheduleNote, setQuickScheduleNote] = useState<string>('');
  const [isSavingQuickSchedule, setIsSavingQuickSchedule] = useState<boolean>(false);

  // Collaborator -> Admin Alert Modal
  const [selectedSaleForCollectorAlert, setSelectedSaleForCollectorAlert] =
    useState<SaleRecord | null>(null);
  const [collectorAlertType, setCollectorAlertType] = useState<RouteCollectorAlert['alertType']>(
    'customer_absent'
  );
  const [collectorAlertMessage, setCollectorAlertMessage] = useState<string>('');
  const [collectorAlertNextDate, setCollectorAlertNextDate] = useState<string>('');
  const [isSendingCollectorAlert, setIsSendingCollectorAlert] = useState<boolean>(false);

  // Direct Create New Credit Debt Modal (from Cuentas por Cobrar — Nuevo o Histórico con Abonos Previos)
  const [showCreateDebtModal, setShowCreateDebtModal] = useState<boolean>(false);
  const [newDebtMode, setNewDebtMode] = useState<'new' | 'historical'>('new');
  const [newDebtOriginalSaleDate, setNewDebtOriginalSaleDate] = useState<string>('');
  const [newDebtCustomSaleNumber, setNewDebtCustomSaleNumber] = useState<string>('');
  const [newDebtCustomCost, setNewDebtCustomCost] = useState<string>('');
  const [newDebtDeductStock, setNewDebtDeductStock] = useState<boolean>(false);
  const [newDebtHistoricalAbonosMode, setNewDebtHistoricalAbonosMode] = useState<
    'detailed' | 'summary'
  >('detailed');
  const [newDebtHistoricalAbonos, setNewDebtHistoricalAbonos] = useState<
    Array<{
      id: string;
      date: string;
      amount: string;
      paymentMethod: 'cash' | 'transfer' | 'card';
      notes: string;
    }>
  >([{ id: 'hist_1', date: '', amount: '', paymentMethod: 'cash', notes: '' }]);
  const [newDebtHistoricalSummaryTotal, setNewDebtHistoricalSummaryTotal] = useState<string>('');
  const [newDebtHistoricalSummaryDate, setNewDebtHistoricalSummaryDate] = useState<string>('');
  const [newDebtHistoricalSummaryNotes, setNewDebtHistoricalSummaryNotes] = useState<string>(
    'Abonos acumulados antes de usar la app'
  );
  const [newDebtCustomerName, setNewDebtCustomerName] = useState<string>('');
  const [newDebtCustomerPhone, setNewDebtCustomerPhone] = useState<string>('');
  const [newDebtCustomerAddress, setNewDebtCustomerAddress] = useState<string>('');
  const [newDebtProductId, setNewDebtProductId] = useState<string>('');
  const [newDebtProductSearch, setNewDebtProductSearch] = useState<string>('');
  const [newDebtCustomItemName, setNewDebtCustomItemName] = useState<string>('');
  const [newDebtCustomCode, setNewDebtCustomCode] = useState<string>('');
  const [newDebtCustomCategory, setNewDebtCustomCategory] = useState<string>('General');
  const [newDebtAlsoCreateInInventory, setNewDebtAlsoCreateInInventory] = useState<boolean>(false);
  const [newDebtDeferPricing, setNewDebtDeferPricing] = useState<boolean>(false);
  const [newDebtTotalAmount, setNewDebtTotalAmount] = useState<string>('');
  const [newDebtInitialAbono, setNewDebtInitialAbono] = useState<string>('0');
  const [newDebtInstallmentAmount, setNewDebtInstallmentAmount] = useState<string>('');
  const [newDebtFrequency, setNewDebtFrequency] = useState<
    'daily' | 'weekly' | 'biweekly' | 'monthly'
  >('weekly');
  const [newDebtNextPaymentDate, setNewDebtNextPaymentDate] = useState<string>('');
  const [newDebtCollectorUsername, setNewDebtCollectorUsername] = useState<string>('');
  const [newDebtNotes, setNewDebtNotes] = useState<string>('');
  const [newDebtGpsCoords, setNewDebtGpsCoords] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    formattedAddress?: string;
    plusCode?: string;
  } | null>(null);
  const [isCreatingDebt, setIsCreatingDebt] = useState<boolean>(false);
  const [selectedSaleForGpsModal, setSelectedSaleForGpsModal] = useState<SaleRecord | null>(null);
  const [showNewDebtMapPicker, setShowNewDebtMapPicker] = useState<boolean>(false);
  const [showAllCustomersMapModal, setShowAllCustomersMapModal] = useState<boolean>(false);
  const [isCapturingInlineGps, setIsCapturingInlineGps] = useState<boolean>(false);
  const [selectedSaleForDelete, setSelectedSaleForDelete] = useState<SaleRecord | null>(null);
  const [deleteAdminPassword, setDeleteAdminPassword] = useState<string>('');
  const [showDeletePassword, setShowDeletePassword] = useState<boolean>(false);
  const [deleteAuthError, setDeleteAuthError] = useState<string>('');
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);
  const [selectedSaleForSettle, setSelectedSaleForSettle] = useState<SaleRecord | null>(null);
  const [settlePayoffInput, setSettlePayoffInput] = useState<string>('');
  const [settlePaidWithin3Months, setSettlePaidWithin3Months] = useState<boolean>(true);
  const [settleMethod, setSettleMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [settleNotes, setSettleNotes] = useState<string>('');
  const [isSubmittingSettle, setIsSubmittingSettle] = useState<boolean>(false);

  const inventoryCostMap = useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((p) => map.set((p.code || '').trim().toLowerCase(), Number(p.cost) || 0));
    return map;
  }, [inventory]);

  const creditAccountControls = useMemo(
    () => posFinanceData.creditAccountControls || {},
    [posFinanceData.creditAccountControls]
  );

  const getLocalTodayIso = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const addDaysToIso = (daysToAdd: number, baseIso?: string) => {
    const base =
      baseIso && /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
        ? new Date(`${baseIso}T12:00:00`)
        : new Date();
    base.setDate(base.getDate() + daysToAdd);
    const yyyy = base.getFullYear();
    const mm = String(base.getMonth() + 1).padStart(2, '0');
    const dd = String(base.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const calculateNextDateByFrequency = (
    frequency?: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom',
    currentEffectiveDate?: string
  ): string => {
    const todayIso = getLocalTodayIso();
    const baseDate =
      currentEffectiveDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(currentEffectiveDate) &&
      currentEffectiveDate > todayIso
        ? currentEffectiveDate
        : todayIso;
    const effectiveFreq =
      frequency && frequency !== 'custom'
        ? frequency
        : routeCollectorConfig.defaultPaymentFrequency || 'weekly';
    const daysMap: Record<'daily' | 'weekly' | 'biweekly' | 'monthly', number> = {
      daily: 1,
      weekly: 7,
      biweekly: 15,
      monthly: 30,
    };
    return addDaysToIso(daysMap[effectiveFreq] || 7, baseDate);
  };

  const getSaleCreditAnalytics = (sale: SaleRecord) => {
    const controlMeta: CreditAccountControlMeta | undefined = creditAccountControls[sale.id];
    const totalSale = Math.max(0, Number(sale.total) || 0);

    const calculatedItemsCost =
      (sale.items || []).reduce((acc, it) => {
        const unitCost =
          Number(it.cost) > 0
            ? Number(it.cost)
            : inventoryCostMap.get((it.code || '').trim().toLowerCase()) || 0;
        return acc + unitCost * (Number(it.quantity) || 1);
      }, 0) + (Number(sale.shippingCost) || 0);

    const hasCustomCost =
      controlMeta?.customTotalCost !== undefined &&
      controlMeta.customTotalCost !== null &&
      !Number.isNaN(Number(controlMeta.customTotalCost));

    const totalCost = Math.max(
      0,
      hasCustomCost ? Number(controlMeta!.customTotalCost) : calculatedItemsCost
    );
    const expectedTotalProfit = Math.max(0, totalSale - totalCost);

    const paid = Math.max(0, Number(sale.amountPaid) || 0);
    const balanceDue =
      sale.balanceDue !== undefined
        ? Math.max(0, Number(sale.balanceDue))
        : Math.max(0, totalSale - paid);
    const isPricingPending = Boolean(sale.isCreditPricingPending || controlMeta?.isPricingPending);
    const isPaid = !isPricingPending && (balanceDue <= 0.01 || sale.creditStatus === 'paid');

    const costRecovered = Math.min(totalCost, paid);
    const costRemainingToRecover = Math.max(0, totalCost - paid);
    const isCostRecovered = totalCost > 0 ? paid >= totalCost - 0.01 : paid > 0;
    const realizedProfitCollected = Math.max(0, paid - totalCost);
    const remainingProfitToCollect = isCostRecovered
      ? balanceDue
      : Math.min(balanceDue, expectedTotalProfit);

    const costRecoveryPercent =
      totalCost > 0 ? Math.min(100, (costRecovered / totalCost) * 100) : 100;
    const profitCollectionPercent =
      expectedTotalProfit > 0
        ? Math.min(100, (realizedProfitCollected / expectedTotalProfit) * 100)
        : 0;

    // Collection Alert Calculation
    const todayIso = getLocalTodayIso();
    const effectiveNextDate = controlMeta?.nextPaymentDate || sale.creditDueDate || '';
    let daysDiff: number | null = null;
    if (effectiveNextDate && /^\d{4}-\d{2}-\d{2}$/.test(effectiveNextDate)) {
      const targetMs = new Date(`${effectiveNextDate}T00:00:00`).getTime();
      const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
      daysDiff = Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
    }

    let alertStatus: 'paid' | 'overdue' | 'due_today' | 'upcoming' | 'on_track' = 'on_track';
    const alertThresholdDays = routeCollectorConfig.upcomingAlertDays || 3;
    if (isPaid) {
      alertStatus = 'paid';
    } else if (daysDiff !== null && daysDiff < 0) {
      alertStatus = 'overdue';
    } else if (daysDiff !== null && daysDiff === 0) {
      alertStatus = 'due_today';
    } else if (daysDiff !== null && daysDiff > 0 && daysDiff <= alertThresholdDays) {
      alertStatus = 'upcoming';
    }

    const notices = controlMeta?.notices || [];
    const noticeCount = controlMeta?.noticeCount ?? notices.length;

    return {
      controlMeta,
      totalSale,
      calculatedItemsCost,
      hasCustomCost,
      totalCost,
      expectedTotalProfit,
      paid,
      balanceDue,
      isPricingPending,
      isPaid,
      costRecovered,
      costRemainingToRecover,
      isCostRecovered,
      realizedProfitCollected,
      remainingProfitToCollect,
      costRecoveryPercent,
      profitCollectionPercent,
      effectiveNextDate,
      daysDiff,
      alertStatus,
      notices,
      noticeCount,
    };
  };

  const creditSales = useMemo(() => {
    const allCredits = sales.filter(
      (s) =>
        s.status === 'completed' &&
        (s.paymentMethod === 'credit' ||
          (s.balanceDue !== undefined && s.balanceDue > 0) ||
          (s.creditPayments && s.creditPayments.length > 0))
    );

    // If collaborator is a Route Collector with 'assigned' scope, show accounts assigned to them or created by them
    if (!isAdminSession && isCurrentUserRouteCollector) {
      const scope =
        matchedCollaborator?.salesPermissions?.routeCollectorScope ||
        userSession?.salesPermissions?.routeCollectorScope ||
        'all';
      const myUsername = normalizeCollectorIdentifier(
        matchedCollaborator?.username || userSession?.username
      );
      const myName = normalizeCollectorIdentifier(
        matchedCollaborator?.name || userSession?.userName
      );
      const assignedList = allCredits.filter((s) => {
        const meta = creditAccountControls[s.id];
        if (doesCreditAccountBelongToCollector(meta, userSession, matchedCollaborator)) {
          return true;
        }
        const createdByMe =
          (Boolean(myUsername) &&
            normalizeCollectorIdentifier(s.cashierUsername) === myUsername) ||
          (Boolean(myName) && normalizeCollectorIdentifier(s.cashier) === myName);
        return createdByMe;
      });

      if (scope === 'assigned' && assignedList.length > 0) {
        return assignedList;
      }
      return allCredits;
    }

    return allCredits;
  }, [
    sales,
    isAdminSession,
    isCurrentUserRouteCollector,
    matchedCollaborator,
    userSession,
    creditAccountControls,
  ]);

  const normalizeCreditSearchText = (value?: string | number | null): string =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const {
    filteredCreditSales,
    isShowingGlobalSearchFallback,
    extraHiddenSearchMatchesCount,
  } = useMemo(() => {
    const normalizedQuery = normalizeCreditSearchText(creditSearch);
    const queryTokens = normalizedQuery ? normalizedQuery.split(' ').filter(Boolean) : [];
    const queryDigits = normalizedQuery.replace(/\D/g, '');

    const matchesSearch = (
      s: SaleRecord,
      analytics: ReturnType<typeof getSaleCreditAnalytics>
    ): boolean => {
      if (queryTokens.length === 0) return true;

      const safeTotal = Number(s.total) || 0;
      const safeBalance = Number(analytics.balanceDue) || 0;
      const itemsText = Array.isArray(s.items)
        ? s.items.map((it) => `${it?.name || ''} ${it?.code || ''}`).join(' ')
        : '';

      const haystack = normalizeCreditSearchText(
        [
          s.customerName,
          s.creditContract?.customerName,
          s.creditContract?.customerIdentity,
          s.customerPhone,
          s.creditContract?.customerPhone,
          s.customerRtn,
          s.customerAddress,
          s.creditContract?.customerAddress,
          s.saleNumber,
          s.notes,
          analytics.controlMeta?.customerAddressOrRoute,
          analytics.controlMeta?.customerGpsFormattedAddress,
          analytics.controlMeta?.assignedCollectorName,
          analytics.controlMeta?.assignedCollectorUsername,
          analytics.controlMeta?.collectionNotes,
          itemsText,
          String(safeTotal),
          safeTotal.toFixed(2),
          String(safeBalance),
          safeBalance.toFixed(2),
        ].join(' ')
      );

      if (queryTokens.every((token) => haystack.includes(token))) {
        return true;
      }

      // Also support searching phone/RTN/identity ignoring dashes and spaces
      if (queryDigits.length >= 4) {
        const digitsHaystack = [
          s.customerPhone,
          s.creditContract?.customerPhone,
          s.customerRtn,
          s.creditContract?.customerIdentity,
          s.saleNumber,
        ]
          .map((v) => String(v || '').replace(/\D/g, ''))
          .join(' ');
        if (digitsHaystack.includes(queryDigits)) {
          return true;
        }
      }

      return false;
    };

    const allSearchMatched: SaleRecord[] = [];
    const strictMatched: SaleRecord[] = [];

    for (const s of creditSales) {
      const analytics = getSaleCreditAnalytics(s);
      const isSearchHit = matchesSearch(s, analytics);
      if (!isSearchHit) continue;

      allSearchMatched.push(s);

      if (selectedCollectorFilter !== 'all') {
        const assignedUname = (analytics.controlMeta?.assignedCollectorUsername || '')
          .trim()
          .toLowerCase();
        if (selectedCollectorFilter === '__unassigned__') {
          if (assignedUname) continue;
        } else if (assignedUname !== selectedCollectorFilter.toLowerCase()) {
          continue;
        }
      }

      if (creditFilter === 'pending' && analytics.isPaid) continue;
      if (creditFilter === 'paid' && !analytics.isPaid) continue;
      if (
        creditFilter === 'alerts' &&
        (analytics.isPaid ||
          (analytics.alertStatus !== 'overdue' &&
            analytics.alertStatus !== 'due_today' &&
            analytics.alertStatus !== 'upcoming'))
      ) {
        continue;
      }
      if (
        creditFilter === 'profit_zone' &&
        (analytics.isPaid || !analytics.isCostRecovered)
      ) {
        continue;
      }
      if (
        creditFilter === 'recovering_cost' &&
        (analytics.isPaid || analytics.isCostRecovered)
      ) {
        continue;
      }

      strictMatched.push(s);
    }

    const fallbackActive =
      Boolean(normalizedQuery) && strictMatched.length === 0 && allSearchMatched.length > 0;
    const extraHidden =
      Boolean(normalizedQuery) && !fallbackActive
        ? Math.max(0, allSearchMatched.length - strictMatched.length)
        : 0;

    return {
      filteredCreditSales: fallbackActive ? allSearchMatched : strictMatched,
      isShowingGlobalSearchFallback: fallbackActive,
      extraHiddenSearchMatchesCount: extraHidden,
    };
  }, [
    creditSales,
    creditSearch,
    creditFilter,
    selectedCollectorFilter,
    creditAccountControls,
    inventoryCostMap,
    routeCollectorConfig.upcomingAlertDays,
  ]);

  const creditPortfolioStats = useMemo(() => {
    let totalReceivable = 0;
    let totalCollectedFromCredits = 0;
    let pendingAccountsCount = 0;
    let paidAccountsCount = 0;
    let overdueCount = 0;
    let dueTodayCount = 0;
    let upcomingCount = 0;
    let totalCostRemainingInStreet = 0;
    let totalProfitRemainingInStreet = 0;
    let totalRealizedProfitInHand = 0;
    let accountsInProfitZoneCount = 0;
    let accountsRecoveringCostCount = 0;
    const alertSales: Array<{
      sale: SaleRecord;
      analytics: ReturnType<typeof getSaleCreditAnalytics>;
    }> = [];
    const cancelledSales: Array<{
      sale: SaleRecord;
      analytics: ReturnType<typeof getSaleCreditAnalytics>;
      cancelledAtTs: number;
    }> = [];

    creditSales.forEach((s) => {
      const a = getSaleCreditAnalytics(s);
      totalCollectedFromCredits += a.paid;
      totalRealizedProfitInHand += a.realizedProfitCollected;

      if (!a.isPaid) {
        totalReceivable += a.balanceDue;
        pendingAccountsCount += 1;
        totalCostRemainingInStreet += a.costRemainingToRecover;
        totalProfitRemainingInStreet += a.remainingProfitToCollect;

        if (a.isCostRecovered) {
          accountsInProfitZoneCount += 1;
        } else {
          accountsRecoveringCostCount += 1;
        }

        if (a.alertStatus === 'overdue') {
          overdueCount += 1;
          alertSales.push({ sale: s, analytics: a });
        } else if (a.alertStatus === 'due_today') {
          dueTodayCount += 1;
          alertSales.push({ sale: s, analytics: a });
        } else if (a.alertStatus === 'upcoming') {
          upcomingCount += 1;
          alertSales.push({ sale: s, analytics: a });
        }
      } else {
        paidAccountsCount += 1;
        const latestPaymentTs = (s.creditPayments || []).reduce(
          (maxTs, cp) => Math.max(maxTs, Number(cp.timestamp) || 0),
          0
        );
        const cancelledAtTs = Math.max(
          Number(s.creditSettlement?.settledAt) || 0,
          latestPaymentTs,
          Number(s.timestamp) || 0
        );
        cancelledSales.push({ sale: s, analytics: a, cancelledAtTs });
      }
    });

    // Sort alerts: overdue first, then due_today, then upcoming
    alertSales.sort((x, y) => {
      const rank = { overdue: 0, due_today: 1, upcoming: 2, on_track: 3, paid: 4 };
      return rank[x.analytics.alertStatus] - rank[y.analytics.alertStatus];
    });

    // Sort cancelled accounts: most recently cancelled first
    cancelledSales.sort((x, y) => y.cancelledAtTs - x.cancelledAtTs);

    return {
      totalReceivable,
      totalCollectedFromCredits,
      pendingAccountsCount,
      paidAccountsCount,
      overdueCount,
      dueTodayCount,
      upcomingCount,
      totalAlertsCount: overdueCount + dueTodayCount + upcomingCount,
      totalCostRemainingInStreet,
      totalProfitRemainingInStreet,
      totalRealizedProfitInHand,
      accountsInProfitZoneCount,
      accountsRecoveringCostCount,
      alertSales,
      cancelledSales,
    };
  }, [creditSales, creditAccountControls, inventoryCostMap]);

  const openAboneModalForSale = (sale: SaleRecord) => {
    const analytics = getSaleCreditAnalytics(sale);
    setSelectedSaleForAbone(sale);
    setAboneAmount(
      analytics.controlMeta?.installmentAmount &&
        analytics.controlMeta.installmentAmount <= analytics.balanceDue
        ? analytics.controlMeta.installmentAmount.toFixed(2)
        : analytics.balanceDue.toFixed(2)
    );
    setAboneMethod('cash');
    setAboneNotes('');
    setAboneIsHistorical(false);
    setAboneCustomDate(addDaysToIso(-7));
    if (routeCollectorConfig.autoCalculateNextDateOnAbone !== false) {
      const nextAutoDate = calculateNextDateByFrequency(
        analytics.controlMeta?.paymentFrequency,
        analytics.effectiveNextDate
      );
      setAboneNextDate(nextAutoDate);
    } else {
      setAboneNextDate(analytics.effectiveNextDate || '');
    }
  };

  const filteredInventoryForControl = useMemo(() => {
    const q = ctrlProductSearch.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [inventory, ctrlProductSearch]);

  const filteredInventoryForDebt = useMemo(() => {
    const q = newDebtProductSearch.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [inventory, newDebtProductSearch]);

  const openControlModalForSale = (sale: SaleRecord) => {
    const a = getSaleCreditAnalytics(sale);
    const firstItem = sale.items?.[0];
    const matchedInv = firstItem
      ? inventory.find(
          (p) =>
            (firstItem.productId && p.id === firstItem.productId) ||
            (firstItem.code &&
              firstItem.code.trim().toUpperCase() !== 'CREDITO' &&
              p.code.trim().toLowerCase() === firstItem.code.trim().toLowerCase())
        )
      : undefined;

    setSelectedSaleForControl(sale);
    setCtrlCustomCost(
      a.totalCost > 0 ? a.totalCost.toFixed(2) : a.isPricingPending ? '' : '0.00'
    );
    setCtrlItemName(firstItem?.name || '');
    setCtrlItemCode(firstItem?.code || '');
    setCtrlLinkedProductId(matchedInv?.id || '');
    setCtrlProductSearch('');
    setCtrlCreditSalePrice(
      a.totalSale > 0 ? a.totalSale.toFixed(2) : a.isPricingPending ? '' : '0.00'
    );
    setCtrlLeavePricingPending(Boolean(a.isPricingPending));
    setCtrlAlsoSaveToInventory(false);
    setCtrlNextPaymentDate(a.effectiveNextDate || '');
    setCtrlFrequency(
      a.controlMeta?.paymentFrequency || routeCollectorConfig.defaultPaymentFrequency || 'weekly'
    );
    setCtrlInstallmentAmount(
      a.controlMeta?.installmentAmount && a.controlMeta.installmentAmount > 0
        ? a.controlMeta.installmentAmount.toFixed(2)
        : ''
    );
    setCtrlNotes(a.controlMeta?.collectionNotes || '');
    setCtrlAssignedCollectorUsername(a.controlMeta?.assignedCollectorUsername || '');
    setCtrlCustomerAddressOrRoute(a.controlMeta?.customerAddressOrRoute || '');
    setManualNoticeNote('');
  };

  const handleSaveCreditAccountControl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForControl) return;

    const cleanItemName = ctrlItemName.trim();
    const parsedSalePrice = Math.max(0, parseFloat(ctrlCreditSalePrice) || 0);
    const parsedCostRaw = parseFloat(ctrlCustomCost);
    const parsedCost = !Number.isNaN(parsedCostRaw) && parsedCostRaw >= 0 ? parsedCostRaw : 0;

    if (isAdminSession && !ctrlLeavePricingPending && parsedSalePrice <= 0) {
      showToast(
        'Ingresa el Precio de Venta al Crédito (L.) o marca la casilla para dejarlo pendiente.',
        'warning'
      );
      return;
    }

    setIsSavingControl(true);
    try {
      const existingMeta = creditAccountControls[selectedSaleForControl.id] || {
        saleId: selectedSaleForControl.id,
      };
      const parsedInstallment = parseFloat(ctrlInstallmentAmount);
      const cleanAssignedUname = normalizeCollectorIdentifier(ctrlAssignedCollectorUsername);
      const matchedCollector = collaboratorUsers.find(
        (u) =>
          normalizeCollectorIdentifier(u.username) === cleanAssignedUname ||
          normalizeCollectorIdentifier(u.name) === cleanAssignedUname
      );

      let linkedProduct = ctrlLinkedProductId
        ? inventory.find((p) => p.id === ctrlLinkedProductId)
        : undefined;

      // Optionally save or update this article in Inventory ONLY for new (non-historical) credits
      if (
        isAdminSession &&
        !selectedSaleForControl.isHistoricalPreApp &&
        ctrlAlsoSaveToInventory &&
        onSaveProduct &&
        cleanItemName
      ) {
        if (linkedProduct) {
          const updatedProd: Product = {
            ...linkedProduct,
            name: cleanItemName,
            cost: parsedCost > 0 ? parsedCost : linkedProduct.cost,
            ...(parsedSalePrice > 0 ? { creditPrice: parsedSalePrice } : {}),
          };
          await onSaveProduct(updatedProd, linkedProduct.code);
          linkedProduct = updatedProd;
        } else {
          const generatedCode =
            ctrlItemCode.trim() && ctrlItemCode.trim().toUpperCase() !== 'CREDITO'
              ? ctrlItemCode.trim()
              : `ART-${String(Date.now()).slice(-6)}`;
          const newProd: Product = {
            id: generatedCode,
            companyId: storeSettings.companyId || 'gosen',
            code: generatedCode,
            name: cleanItemName,
            category: 'General',
            cost: parsedCost,
            price: parsedSalePrice,
            ...(parsedSalePrice > 0 ? { creditPrice: parsedSalePrice } : {}),
            stock: 0,
          };
          await onSaveProduct(newProd);
          linkedProduct = newProd;
        }
      }

      const effectivePendingFlag = Boolean(
        ctrlLeavePricingPending && parsedSalePrice <= 0
      );

      const updatedMeta: CreditAccountControlMeta = {
        ...existingMeta,
        saleId: selectedSaleForControl.id,
        customTotalCost: canViewCostsAndProfits
          ? parsedCost
          : existingMeta.customTotalCost,
        isPricingPending: canViewCostsAndProfits
          ? effectivePendingFlag
          : existingMeta.isPricingPending,
        nextPaymentDate: ctrlNextPaymentDate.trim() || undefined,
        paymentFrequency: ctrlFrequency,
        installmentAmount:
          !Number.isNaN(parsedInstallment) && parsedInstallment > 0 ? parsedInstallment : undefined,
        collectionNotes: ctrlNotes.trim() || undefined,
        assignedCollectorId: isAdminSession
          ? matchedCollector?.id || undefined
          : existingMeta.assignedCollectorId,
        assignedCollectorUsername: isAdminSession
          ? matchedCollector?.username || (cleanAssignedUname || undefined)
          : existingMeta.assignedCollectorUsername,
        assignedCollectorName: isAdminSession
          ? matchedCollector?.name || undefined
          : existingMeta.assignedCollectorName,
        customerAddressOrRoute: ctrlCustomerAddressOrRoute.trim() || undefined,
      };

      // Update SaleRecord items, cost, and credit sale price when edited by Admin
      if (isAdminSession && onUpdateSale) {
        const origItems = Array.isArray(selectedSaleForControl.items)
          ? selectedSaleForControl.items
          : [];
        const firstOrig = origItems[0];
        const origName = firstOrig?.name || '';
        const origCost = Number(firstOrig?.cost) || 0;
        const origTotal = Number(selectedSaleForControl.total) || 0;
        const origPending = Boolean(selectedSaleForControl.isCreditPricingPending);

        const cleanItemCode = ctrlItemCode.trim();
        const itemOrPriceChanged =
          (cleanItemName && cleanItemName !== origName) ||
          (cleanItemCode && cleanItemCode !== (firstOrig?.code || '')) ||
          Math.abs(parsedSalePrice - origTotal) > 0.009 ||
          Math.abs(parsedCost - origCost) > 0.009 ||
          effectivePendingFlag !== origPending ||
          Boolean(linkedProduct && linkedProduct.code !== firstOrig?.code);

        if (itemOrPriceChanged) {
          let nextItems = origItems.map((it) => ({ ...it }));
          if (nextItems.length === 0) {
            nextItems = [
              {
                productId: linkedProduct?.id || `custom_${Date.now()}`,
                code: linkedProduct?.code || cleanItemCode || 'CREDITO',
                name: cleanItemName || 'Artículo Financiado al Crédito',
                category: linkedProduct?.category || 'Crédito',
                cost: parsedCost,
                price: parsedSalePrice,
                creditPrice: parsedSalePrice,
                unitDiscount: 0,
                quantity: 1,
                subtotal: parsedSalePrice,
              },
            ];
          } else if (nextItems.length === 1) {
            const qty = Math.max(1, Number(nextItems[0].quantity) || 1);
            const unitCredit = Number((parsedSalePrice / qty).toFixed(2));
            const unitCost = Number((parsedCost / qty).toFixed(2));
            const canSafelyUpdateCode =
              Boolean(selectedSaleForControl.skipInventoryDeduction) ||
              !nextItems[0].code ||
              nextItems[0].code.toUpperCase() === 'CREDITO';
            nextItems[0] = {
              ...nextItems[0],
              productId: linkedProduct?.id || nextItems[0].productId,
              code: canSafelyUpdateCode
                ? linkedProduct?.code || cleanItemCode || nextItems[0].code || 'CREDITO'
                : nextItems[0].code || 'CREDITO',
              name: cleanItemName || nextItems[0].name,
              category: linkedProduct?.category || nextItems[0].category || 'Crédito',
              cost: unitCost,
              price: unitCredit,
              creditPrice: unitCredit,
              subtotal: parsedSalePrice,
            };
          } else {
            nextItems[0] = {
              ...nextItems[0],
              ...(cleanItemName ? { name: cleanItemName } : {}),
              cost: parsedCost,
            };
          }

          const paidSoFar = Math.max(0, Number(selectedSaleForControl.amountPaid) || 0);
          const nextBalance = Math.max(0, Number((parsedSalePrice - paidSoFar).toFixed(2)));
          const updatedSale: SaleRecord = {
            ...selectedSaleForControl,
            items: nextItems,
            subtotal: parsedSalePrice,
            discount: 0,
            tax: 0,
            total: parsedSalePrice,
            balanceDue: nextBalance,
            creditStatus: effectivePendingFlag || nextBalance > 0.01 ? 'pending' : 'paid',
            isCreditPricingPending: effectivePendingFlag,
            ...(selectedSaleForControl.skipInventoryDeduction ||
            selectedSaleForControl.isHistoricalPreApp
              ? { skipInventoryDeduction: true }
              : {}),
            lastEditedBy: currentUserName,
            lastEditedAt: new Date().toLocaleString('es-HN'),
          };
          await onUpdateSale(selectedSaleForControl, updatedSale);
        }
      }

      const currentEnabled = new Set(
        (routeCollectorConfig.enabledCollectorUsernames || []).map((u) =>
          normalizeCollectorIdentifier(u)
        )
      );
      if (isAdminSession && cleanAssignedUname) {
        currentEnabled.add(
          normalizeCollectorIdentifier(matchedCollector?.username || cleanAssignedUname)
        );
      }

      if (isAdminSession && matchedCollector && onSaveUser) {
        await onSaveUser({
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

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: {
          ...creditAccountControls,
          [selectedSaleForControl.id]: updatedMeta,
        },
        routeCollectorConfig: {
          ...routeCollectorConfig,
          enabledCollectorUsernames: Array.from(currentEnabled),
        },
        updatedAt: Date.now(),
      });

      showToast(
        `Cuenta de ${selectedSaleForControl.customerName || 'Cliente'} actualizada correctamente${
          matchedCollector ? ` (Cobrador: ${matchedCollector.name})` : ''
        }.`,
        'success'
      );
      setSelectedSaleForControl(null);
    } finally {
      setIsSavingControl(false);
    }
  };

  const handleQuickScheduleNextDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForQuickSchedule || !quickScheduleDate.trim()) {
      showToast('Selecciona la fecha del siguiente cobro.', 'warning');
      return;
    }
    setIsSavingQuickSchedule(true);
    try {
      const now = new Date();
      const dateStr = now.toLocaleString('es-HN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const existingMeta = creditAccountControls[selectedSaleForQuickSchedule.id] || {
        saleId: selectedSaleForQuickSchedule.id,
      };
      const updatedMeta: CreditAccountControlMeta = {
        ...existingMeta,
        saleId: selectedSaleForQuickSchedule.id,
        nextPaymentDate: quickScheduleDate.trim(),
        paymentFrequency: quickScheduleFrequency,
        collectionNotes: quickScheduleNote.trim()
          ? `${existingMeta.collectionNotes ? existingMeta.collectionNotes + ' | ' : ''}Próximo cobro (${quickScheduleDate}): ${quickScheduleNote.trim()}`
          : existingMeta.collectionNotes,
      };

      const nextAlerts = [...routeCollectorAlerts];
      if (!isAdminSession && routeCollectorConfig.notifyAdminOnReschedule !== false) {
        nextAlerts.unshift({
          id: `ralert_${Date.now()}`,
          saleId: selectedSaleForQuickSchedule.id,
          saleNumber: selectedSaleForQuickSchedule.saleNumber,
          customerName: selectedSaleForQuickSchedule.customerName || 'Cliente',
          customerPhone: selectedSaleForQuickSchedule.customerPhone,
          collectorId: userSession?.userId,
          collectorUsername: userSession?.username || 'cobrador',
          collectorName: currentUserName,
          alertType: 'rescheduled_date',
          title: `📅 Siguiente cobro programado para ${quickScheduleDate}`,
          message:
            quickScheduleNote.trim() ||
            `El cobrador ${currentUserName} programó el siguiente cobro de ${selectedSaleForQuickSchedule.customerName || 'Cliente'} para el ${quickScheduleDate}.`,
          scheduledNextDate: quickScheduleDate.trim(),
          timestamp: now.getTime(),
          dateFormatted: dateStr,
          status: 'unread',
        });
      }

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: {
          ...creditAccountControls,
          [selectedSaleForQuickSchedule.id]: updatedMeta,
        },
        routeCollectorAlerts: nextAlerts.slice(0, 300),
        updatedAt: Date.now(),
      });

      showToast(
        `Siguiente cobro de ${selectedSaleForQuickSchedule.customerName || 'Cliente'} programado para el ${quickScheduleDate}.`,
        'success'
      );
      setSelectedSaleForQuickSchedule(null);
      setQuickScheduleNote('');
    } finally {
      setIsSavingQuickSchedule(false);
    }
  };

  const handleSendCollectorAlertToAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForCollectorAlert) return;
    setIsSendingCollectorAlert(true);
    try {
      const now = new Date();
      const dateStr = now.toLocaleString('es-HN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const titleMap: Record<RouteCollectorAlert['alertType'], string> = {
        abono_collected: '💵 Abono cobrado en ruta',
        rescheduled_date: '📅 Cliente solicitó reprogramar fecha de cobro',
        customer_absent: '🏠 Cliente no se encontraba en domicilio / negocio',
        promise_to_pay: '🤝 Cliente prometió realizar pago en fecha acordada',
        refused_or_issue: '🚨 Cliente con inconveniente de pago / Requiere Admin',
        gps_location_saved: '📍 Ubicación GPS del cliente guardada en sitio',
        custom_report: '📝 Reporte de Cobrador de Ruta',
      };

      const defaultMsgMap: Record<RouteCollectorAlert['alertType'], string> = {
        abono_collected: `Abono cobrado en ruta a ${selectedSaleForCollectorAlert.customerName}.`,
        rescheduled_date: `El cliente solicitó reprogramar la fecha de cobro${collectorAlertNextDate ? ` para el ${collectorAlertNextDate}` : ''}.`,
        customer_absent: `Se visitó al cliente ${selectedSaleForCollectorAlert.customerName} en ruta pero no se encontraba en su domicilio/negocio.`,
        promise_to_pay: `El cliente ${selectedSaleForCollectorAlert.customerName} se comprometió a pagar${collectorAlertNextDate ? ` el día ${collectorAlertNextDate}` : ' próximamente'}.`,
        refused_or_issue: `Atención Administrador: El cliente ${selectedSaleForCollectorAlert.customerName} presentó inconveniente o negativa de pago. Requiere seguimiento.`,
        gps_location_saved: `Se capturó la dirección GPS del cliente ${selectedSaleForCollectorAlert.customerName} en el lugar.`,
        custom_report: `Reporte de ruta sobre la cuenta ${selectedSaleForCollectorAlert.saleNumber}.`,
      };

      const newAlert: RouteCollectorAlert = {
        id: `ralert_${Date.now()}`,
        saleId: selectedSaleForCollectorAlert.id,
        saleNumber: selectedSaleForCollectorAlert.saleNumber,
        customerName: selectedSaleForCollectorAlert.customerName || 'Cliente',
        customerPhone: selectedSaleForCollectorAlert.customerPhone,
        collectorId: userSession?.userId,
        collectorUsername: userSession?.username || 'cobrador',
        collectorName: currentUserName,
        alertType: collectorAlertType,
        title: titleMap[collectorAlertType],
        message: collectorAlertMessage.trim() || defaultMsgMap[collectorAlertType],
        scheduledNextDate: collectorAlertNextDate.trim() || undefined,
        timestamp: now.getTime(),
        dateFormatted: dateStr,
        status: 'unread',
      };

      const nextControls = { ...creditAccountControls };
      if (collectorAlertNextDate.trim()) {
        const existingMeta = nextControls[selectedSaleForCollectorAlert.id] || {
          saleId: selectedSaleForCollectorAlert.id,
        };
        nextControls[selectedSaleForCollectorAlert.id] = {
          ...existingMeta,
          saleId: selectedSaleForCollectorAlert.id,
          nextPaymentDate: collectorAlertNextDate.trim(),
        };
      }

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: nextControls,
        routeCollectorAlerts: [newAlert, ...routeCollectorAlerts].slice(0, 300),
        updatedAt: Date.now(),
      });

      showToast(
        `Alerta enviada al Administrador sobre ${selectedSaleForCollectorAlert.customerName || 'Cliente'}.`,
        'success'
      );
      setSelectedSaleForCollectorAlert(null);
      setCollectorAlertMessage('');
      setCollectorAlertNextDate('');
    } finally {
      setIsSendingCollectorAlert(false);
    }
  };

  const handleMarkCollectorAlertReviewed = async (alertId: string) => {
    const updatedAlerts = routeCollectorAlerts.map((a) =>
      a.id === alertId
        ? {
            ...a,
            status: 'reviewed' as const,
            reviewedBy: currentUserName,
            reviewedAt: Date.now(),
          }
        : a
    );
    await onSavePOSFinanceData({
      ...posFinanceData,
      routeCollectorAlerts: updatedAlerts,
      updatedAt: Date.now(),
    });
  };

  const handleMarkAllCollectorAlertsReviewed = async () => {
    const updatedAlerts = routeCollectorAlerts.map((a) => ({
      ...a,
      status: 'reviewed' as const,
      reviewedBy: currentUserName,
      reviewedAt: Date.now(),
    }));
    await onSavePOSFinanceData({
      ...posFinanceData,
      routeCollectorAlerts: updatedAlerts,
      updatedAt: Date.now(),
    });
    showToast('Todas las alertas de cobradores fueron marcadas como revisadas.', 'success');
  };

  const handleToggleCollaboratorRouteCollector = async (
    collab: UserAccount,
    enable: boolean,
    scope: 'all' | 'assigned' = 'all'
  ) => {
    const cleanUname = collab.username.trim().toLowerCase();
    const currentEnabled = new Set(
      (routeCollectorConfig.enabledCollectorUsernames || []).map((u) => u.trim().toLowerCase())
    );
    if (enable) {
      currentEnabled.add(cleanUname);
    } else {
      currentEnabled.delete(cleanUname);
    }

    if (onSaveUser) {
      await onSaveUser({
        ...collab,
        allowedTabs: collab.allowedTabs?.includes('sales')
          ? collab.allowedTabs
          : [...(collab.allowedTabs || []), 'sales'],
        salesPermissions: {
          canEditSales:
            collab.salesPermissions?.canEditSales !== undefined
              ? collab.salesPermissions.canEditSales
              : true,
          canCancelSales: Boolean(collab.salesPermissions?.canCancelSales),
          canViewCostsAndProfits: Boolean(collab.salesPermissions?.canViewCostsAndProfits),
          allowedWarehouseIds: collab.salesPermissions?.allowedWarehouseIds || collab.allowedWarehouseIds,
          isRouteCollector: enable,
          routeCollectorScope: scope,
        },
      });
    }

    await onSavePOSFinanceData({
      ...posFinanceData,
      routeCollectorConfig: {
        ...routeCollectorConfig,
        enabledCollectorUsernames: Array.from(currentEnabled),
      },
      updatedAt: Date.now(),
    });

    showToast(
      enable
        ? `Panel de Cobrador de Ruta habilitado para ${collab.name} (@${collab.username}).`
        : `Panel de Cobrador de Ruta desactivado para ${collab.name}.`,
      'success'
    );
  };

  const parseIsoDateToNoonMs = (isoStr: string, fallbackDaysAgo = 0): number => {
    if (isoStr && /^\d{4}-\d{2}-\d{2}$/.test(isoStr.trim())) {
      const parsed = new Date(`${isoStr.trim()}T12:00:00`).getTime();
      if (!Number.isNaN(parsed)) return parsed;
    }
    return Date.now() - fallbackDaysAgo * 24 * 60 * 60 * 1000;
  };

  const formatHistoricalDateEs = (ms: number): string => {
    return new Date(ms).toLocaleDateString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const openCreateDebtModal = (mode: 'new' | 'historical') => {
    const defaultFreq = routeCollectorConfig.defaultPaymentFrequency || 'weekly';
    setNewDebtMode(mode);
    setNewDebtOriginalSaleDate(addDaysToIso(-30));
    setNewDebtCustomSaleNumber('');
    setNewDebtCustomCost('');
    setNewDebtProductSearch('');
    setNewDebtCustomCode('');
    setNewDebtCustomCategory('General');
    setNewDebtAlsoCreateInInventory(false);
    setNewDebtDeferPricing(false);
    setNewDebtDeductStock(mode === 'new');
    setNewDebtHistoricalAbonosMode('detailed');
    setNewDebtHistoricalAbonos([
      {
        id: `hist_${Date.now()}`,
        date: addDaysToIso(-15),
        amount: '',
        paymentMethod: 'cash',
        notes: '',
      },
    ]);
    setNewDebtHistoricalSummaryTotal('');
    setNewDebtHistoricalSummaryDate(addDaysToIso(-7));
    setNewDebtHistoricalSummaryNotes('Abonos acumulados antes de usar la app');
    setNewDebtInitialAbono('0');
    setNewDebtFrequency(defaultFreq);
    setNewDebtNextPaymentDate(calculateNextDateByFrequency(defaultFreq));
    setShowCreateDebtModal(true);
  };

  const createDebtLiveBreakdown = useMemo(() => {
    const totalAmt = Math.max(0, parseFloat(newDebtTotalAmount) || 0);
    const primaAmt = Math.max(0, parseFloat(newDebtInitialAbono) || 0);
    let priorAbonosAmt = 0;
    let priorAbonosCount = 0;

    if (newDebtMode === 'historical') {
      if (newDebtHistoricalAbonosMode === 'detailed') {
        newDebtHistoricalAbonos.forEach((row) => {
          const val = parseFloat(row.amount);
          if (!Number.isNaN(val) && val > 0) {
            priorAbonosAmt += val;
            priorAbonosCount += 1;
          }
        });
      } else {
        const sumVal = parseFloat(newDebtHistoricalSummaryTotal);
        if (!Number.isNaN(sumVal) && sumVal > 0) {
          priorAbonosAmt = sumVal;
          priorAbonosCount = 1;
        }
      }
    }

    const totalPaidSoFar = primaAmt + priorAbonosAmt;
    const balanceDue = Math.max(0, Number((totalAmt - totalPaidSoFar).toFixed(2)));
    const totalRecordsCount = (primaAmt > 0 ? 1 : 0) + priorAbonosCount;

    return {
      totalAmt,
      primaAmt,
      priorAbonosAmt,
      priorAbonosCount,
      totalPaidSoFar,
      balanceDue,
      totalRecordsCount,
    };
  }, [
    newDebtTotalAmount,
    newDebtInitialAbono,
    newDebtMode,
    newDebtHistoricalAbonosMode,
    newDebtHistoricalAbonos,
    newDebtHistoricalSummaryTotal,
  ]);

  const handleCreateDirectCreditDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRecordSale) {
      showToast('Para crear una deuda usa el botón de Nueva Venta o recarga la vista.', 'warning');
      return;
    }
    const cleanCust = newDebtCustomerName.trim();
    if (!cleanCust) {
      showToast('Ingresa el nombre del cliente para la cuenta por cobrar.', 'warning');
      return;
    }
    const totalAmt = Math.max(0, parseFloat(newDebtTotalAmount) || 0);
    const isDeferringPricing = Boolean(isAdminSession && newDebtDeferPricing && totalAmt <= 0);
    if (!isDeferringPricing && totalAmt <= 0) {
      showToast(
        'Ingresa el Precio de Venta al Crédito o marca la casilla para definir los precios después.',
        'warning'
      );
      return;
    }

    const matchedProductInitial =
      inventory.find((p) => p.id === newDebtProductId || p.code === newDebtProductId) ||
      (newDebtCustomCode.trim()
        ? inventory.find(
            (p) => p.code.trim().toLowerCase() === newDebtCustomCode.trim().toLowerCase()
          )
        : undefined) ||
      (newDebtCustomItemName.trim()
        ? inventory.find(
            (p) => p.name.trim().toLowerCase() === newDebtCustomItemName.trim().toLowerCase()
          )
        : undefined);
    if (!newDebtCustomItemName.trim() && !matchedProductInitial) {
      showToast('Ingresa el nombre o descripción del artículo del crédito.', 'warning');
      return;
    }

    const isHistorical = newDebtMode === 'historical';
    const primaAmt = Math.max(0, parseFloat(newDebtInitialAbono) || 0);

    const now = new Date();
    const saleTs = isHistorical
      ? parseIsoDateToNoonMs(newDebtOriginalSaleDate, 30)
      : now.getTime();
    const saleDateFormatted = isHistorical
      ? formatHistoricalDateEs(saleTs)
      : now.toLocaleString('es-HN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    const initialPayments: CreditPaymentAbone[] = [];

    if (primaAmt > 0) {
      initialPayments.push({
        id: `abn_init_${Date.now()}`,
        amount: primaAmt,
        paymentMethod: 'cash',
        timestamp: saleTs,
        date: saleDateFormatted,
        receivedBy: currentUserName,
        notes: isHistorical
          ? 'Prima / Enganche inicial (anterior a la app)'
          : 'Prima / Abono inicial al crear cuenta por cobrar',
        ...(isHistorical ? { isHistoricalPreApp: true } : {}),
      });
    }

    if (isHistorical) {
      if (newDebtHistoricalAbonosMode === 'detailed') {
        newDebtHistoricalAbonos.forEach((row, idx) => {
          const rowAmt = parseFloat(row.amount);
          if (Number.isNaN(rowAmt) || rowAmt <= 0) return;
          const rowTs = parseIsoDateToNoonMs(row.date || newDebtOriginalSaleDate, Math.max(1, 20 - idx));
          initialPayments.push({
            id: `abn_hist_${Date.now()}_${idx}`,
            amount: Number(rowAmt.toFixed(2)),
            paymentMethod: row.paymentMethod || 'cash',
            timestamp: rowTs + idx,
            date: formatHistoricalDateEs(rowTs),
            receivedBy: currentUserName,
            notes: row.notes.trim() || `Abono previo #${idx + 1} (antes de la app)`,
            isHistoricalPreApp: true,
          });
        });
      } else {
        const summaryAmt = parseFloat(newDebtHistoricalSummaryTotal);
        if (!Number.isNaN(summaryAmt) && summaryAmt > 0) {
          const summaryTs = parseIsoDateToNoonMs(
            newDebtHistoricalSummaryDate || newDebtOriginalSaleDate,
            7
          );
          initialPayments.push({
            id: `abn_hist_sum_${Date.now()}`,
            amount: Number(summaryAmt.toFixed(2)),
            paymentMethod: 'cash',
            timestamp: summaryTs,
            date: formatHistoricalDateEs(summaryTs),
            receivedBy: currentUserName,
            notes:
              newDebtHistoricalSummaryNotes.trim() || 'Abonos acumulados antes de usar la app',
            isHistoricalPreApp: true,
          });
        }
      }
      // Sort historical payments chronologically
      initialPayments.sort((a, b) => a.timestamp - b.timestamp);
    }

    const totalPaidAmount = Number(
      initialPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0).toFixed(2)
    );
    if (!isDeferringPricing && totalPaidAmount >= totalAmt - 0.01) {
      showToast(
        'La suma de prima y abonos previos iguala o supera el valor total. El saldo pendiente debe ser mayor a L. 0.00.',
        'warning'
      );
      return;
    }
    const balance = Number(Math.max(0, totalAmt - totalPaidAmount).toFixed(2));

    let matchedProduct = matchedProductInitial;
    const articleTitle =
      newDebtCustomItemName.trim() ||
      (matchedProduct ? matchedProduct.name : 'Artículo Financiado al Crédito');

    const parsedCostVal = parseFloat(newDebtCustomCost);
    const effectiveCost =
      !Number.isNaN(parsedCostVal) && parsedCostVal >= 0
        ? parsedCostVal
        : matchedProduct
        ? Number(matchedProduct.cost) || 0
        : 0;

    setIsCreatingDebt(true);
    try {
      // If the Admin chose to also save this missing article into Inventory (only for NEW credits, never historical)
      if (!isHistorical && !matchedProduct && newDebtAlsoCreateInInventory && onSaveProduct) {
        const generatedCode =
          newDebtCustomCode.trim() || `ART-${String(Date.now()).slice(-6)}`;
        const createdProduct: Product = {
          id: generatedCode,
          companyId: storeSettings.companyId || 'gosen',
          code: generatedCode,
          name: articleTitle,
          category: newDebtCustomCategory.trim() || 'General',
          cost: effectiveCost,
          price: totalAmt,
          ...(totalAmt > 0 ? { creditPrice: totalAmt } : {}),
          stock: 0,
        };
        await onSaveProduct(createdProduct);
        matchedProduct = createdProduct;
      }

      const saleId = `sale_crd_${Date.now()}`;
      const cleanCustomNum = newDebtCustomSaleNumber.trim().slice(0, 40);
      const saleNumber =
        cleanCustomNum ||
        (isHistorical
          ? `CRD-ANT-${String(Date.now()).slice(-5)}`
          : `CRD-${String(Date.now()).slice(-6)}`);

      const effectiveFirstDate =
        newDebtNextPaymentDate.trim() || calculateNextDateByFrequency(newDebtFrequency);

      // Existing/historical credits MUST NEVER add to or subtract from current inventory; only NEW credits deduct stock
      const shouldSkipStock = isHistorical
        ? true
        : !matchedProduct || !newDebtDeductStock;

      const newCreditSaleData: Omit<SaleRecord, 'id'> = {
        saleNumber,
        companyId: storeSettings.companyId || 'gosen',
        date: saleDateFormatted,
        timestamp: saleTs,
        items: [
          {
            productId: matchedProduct?.id || `custom_${Date.now()}`,
            code: matchedProduct?.code || (newDebtCustomCode.trim() || 'CREDITO'),
            name: articleTitle,
            category: matchedProduct?.category || newDebtCustomCategory.trim() || 'Crédito',
            cost: effectiveCost,
            price: totalAmt,
            creditPrice: totalAmt,
            unitDiscount: 0,
            quantity: 1,
            subtotal: totalAmt,
          },
        ],
        totalItems: 1,
        subtotal: totalAmt,
        discount: 0,
        tax: 0,
        total: totalAmt,
        paymentMethod: 'credit',
        customerName: cleanCust,
        customerPhone: newDebtCustomerPhone.trim() || undefined,
        customerAddress: newDebtCustomerAddress.trim() || undefined,
        notes:
          newDebtNotes.trim() ||
          (isHistorical
            ? `Cuenta histórica ingresada con ${initialPayments.length} abono(s) previo(s) (${newDebtFrequency})`
            : `Cuenta por cobrar (${newDebtFrequency})`),
        status: 'completed',
        cashier: currentUserName,
        cashierUserId: userSession?.userId,
        cashierUsername: userSession?.username,
        cashierRole: userSession?.role || 'admin',
        amountPaid: totalPaidAmount,
        change: 0,
        balanceDue: balance,
        creditDueDate: effectiveFirstDate,
        creditStatus: 'pending',
        creditPayments: initialPayments,
        ...(isDeferringPricing ? { isCreditPricingPending: true } : {}),
        ...(isHistorical ? { isHistoricalPreApp: true } : {}),
        ...(shouldSkipStock ? { skipInventoryDeduction: true } : {}),
      };

      const recordedResult = await onRecordSale(newCreditSaleData);
      const recordedSaleId =
        recordedResult && typeof recordedResult === 'object' && 'id' in recordedResult
          ? recordedResult.id
          : saleId;
      const cleanAssignedUname = normalizeCollectorIdentifier(newDebtCollectorUsername);
      const matchedCollector = collaboratorUsers.find(
        (u) =>
          normalizeCollectorIdentifier(u.username) === cleanAssignedUname ||
          normalizeCollectorIdentifier(u.name) === cleanAssignedUname
      );
      const parsedInstallment = parseFloat(newDebtInstallmentAmount);

      const newControlMeta: CreditAccountControlMeta = {
        saleId: recordedSaleId,
        customTotalCost: effectiveCost,
        ...(isDeferringPricing ? { isPricingPending: true } : {}),
        nextPaymentDate: effectiveFirstDate,
        paymentFrequency: newDebtFrequency,
        installmentAmount:
          !Number.isNaN(parsedInstallment) && parsedInstallment > 0 ? parsedInstallment : undefined,
        collectionNotes: newDebtNotes.trim() || undefined,
        assignedCollectorId: matchedCollector?.id || undefined,
        assignedCollectorUsername:
          matchedCollector?.username || (cleanAssignedUname || undefined),
        assignedCollectorName: matchedCollector?.name || undefined,
        customerAddressOrRoute: newDebtCustomerAddress.trim() || undefined,
        customerGpsLat: newDebtGpsCoords?.lat,
        customerGpsLng: newDebtGpsCoords?.lng,
        customerGpsAccuracy: newDebtGpsCoords?.accuracy,
        customerGpsCapturedAt: newDebtGpsCoords ? Date.now() : undefined,
        customerGpsCapturedBy: newDebtGpsCoords ? currentUserName : undefined,
        customerGpsFormattedAddress: newDebtGpsCoords?.formattedAddress,
        customerGpsPlusCode: newDebtGpsCoords?.plusCode,
        autoAdvanceNextDate: true,
      };

      const currentEnabled = new Set(
        (routeCollectorConfig.enabledCollectorUsernames || []).map((u) =>
          normalizeCollectorIdentifier(u)
        )
      );
      if (cleanAssignedUname) {
        currentEnabled.add(
          normalizeCollectorIdentifier(matchedCollector?.username || cleanAssignedUname)
        );
      }

      if (matchedCollector && onSaveUser) {
        await onSaveUser({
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

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: {
          ...creditAccountControls,
          [recordedSaleId]: newControlMeta,
        },
        routeCollectorConfig: {
          ...routeCollectorConfig,
          enabledCollectorUsernames: Array.from(currentEnabled),
        },
        updatedAt: Date.now(),
      });

      showToast(
        isDeferringPricing
          ? `¡Artículo "${articleTitle}" registrado para ${cleanCust}! Podrás agregar el Precio Costo y Precio de Venta al Crédito cuando desees desde "Editar Artículo / Precios".`
          : isHistorical
          ? `¡Cuenta histórica de ${cleanCust} ingresada! Ya abonado: L. ${totalPaidAmount.toFixed(2)} • Saldo pendiente: L. ${balance.toFixed(2)}`
          : `¡Cuenta por cobrar creada para ${cleanCust}! Saldo: L. ${balance.toFixed(2)} • Próximo cobro: ${effectiveFirstDate}`,
        'success'
      );
      setShowCreateDebtModal(false);
      setNewDebtCustomerName('');
      setNewDebtCustomerPhone('');
      setNewDebtCustomerAddress('');
      setNewDebtGpsCoords(null);
      setNewDebtProductId('');
      setNewDebtProductSearch('');
      setNewDebtCustomItemName('');
      setNewDebtCustomCode('');
      setNewDebtCustomCategory('General');
      setNewDebtAlsoCreateInInventory(false);
      setNewDebtDeferPricing(false);
      setNewDebtTotalAmount('');
      setNewDebtCustomCost('');
      setNewDebtCustomSaleNumber('');
      setNewDebtInitialAbono('0');
      setNewDebtInstallmentAmount('');
      setNewDebtNotes('');
      setNewDebtHistoricalSummaryTotal('');
    } finally {
      setIsCreatingDebt(false);
    }
  };

  const openDeleteCreditModal = (sale: SaleRecord) => {
    if (!isAdminSession || !onDeleteSale) return;
    setSelectedSaleForDelete(sale);
    setDeleteAdminPassword('');
    setShowDeletePassword(false);
    setDeleteAuthError('');
  };

  const handleConfirmDeleteCreditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForDelete || !onDeleteSale || !isAdminSession) return;
    const candidatePin = deleteAdminPassword.trim();
    if (!candidatePin) {
      setDeleteAuthError('Ingresa tu contraseña de inicio de sesión para confirmar.');
      return;
    }

    const targetCompanyId =
      userSession?.companyId || storeSettings.companyId || posFinanceData.companyId || 'gosen';

    setIsDeletingAccount(true);
    setDeleteAuthError('');
    try {
      let authorized = false;
      try {
        const res = await fetch('/api/auth/verify-admin-pin', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            companyId: targetCompanyId,
            pin: candidatePin,
          }),
        });
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (res.status === 404 || res.status === 405 || res.status >= 500 || !ct.includes('application/json')) {
          authorized = await verifyAdminPinViaFirestore(targetCompanyId, candidatePin);
        } else {
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.authorized) {
            authorized = true;
          } else if (
            res.status === 403 ||
            (res.status === 401 && (data?.code === 'SESSION_REQUIRED' || data?.authorized === undefined))
          ) {
            authorized = await verifyAdminPinViaFirestore(targetCompanyId, candidatePin);
          } else {
            authorized = false;
          }
        }
      } catch {
        authorized = await verifyAdminPinViaFirestore(targetCompanyId, candidatePin);
      }

      if (!authorized) {
        setDeleteAuthError('Contraseña de inicio de sesión incorrecta. Intenta nuevamente.');
        showToast('Contraseña incorrecta. No se eliminó la cuenta.', 'error');
        return;
      }

      const deletedCust = selectedSaleForDelete.customerName || 'Cliente';
      const deletedNum = selectedSaleForDelete.saleNumber;
      await onDeleteSale(selectedSaleForDelete);
      setSelectedSaleForDelete(null);
      setDeleteAdminPassword('');
      setShowDeletePassword(false);
      setDeleteAuthError('');
      showToast(
        `Cuenta ${deletedNum} (${deletedCust}) eliminada permanentemente.`,
        'success'
      );
    } catch (err: any) {
      console.error('Error al eliminar cuenta por cobrar:', err);
      setDeleteAuthError('Ocurrió un error al eliminar la cuenta. Intenta de nuevo.');
      showToast('Error al intentar eliminar la cuenta.', 'error');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleSaveCustomerGpsAddress = async (
    sale: SaleRecord,
    payload: {
      addressOrRoute: string;
      lat: number;
      lng: number;
      accuracy?: number;
      formattedAddress: string;
      plusCode?: string;
    }
  ) => {
    const now = new Date();
    const dateStr = now.toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const existingMeta: CreditAccountControlMeta = creditAccountControls[sale.id] || {
      saleId: sale.id,
    };

    const updatedMeta: CreditAccountControlMeta = {
      ...existingMeta,
      saleId: sale.id,
      customerAddressOrRoute: payload.addressOrRoute,
      customerGpsLat: payload.lat,
      customerGpsLng: payload.lng,
      customerGpsAccuracy: payload.accuracy,
      customerGpsCapturedAt: now.getTime(),
      customerGpsCapturedBy: currentUserName,
      customerGpsFormattedAddress: payload.formattedAddress,
      customerGpsPlusCode: payload.plusCode,
    };

    const nextAlerts = [...routeCollectorAlerts];
    if (!isAdminSession) {
      const gpsAlert: RouteCollectorAlert = {
        id: `rc_gps_${Date.now()}`,
        saleId: sale.id,
        saleNumber: sale.saleNumber,
        customerName: sale.customerName || 'Cliente',
        customerPhone: sale.customerPhone,
        collectorId: userSession?.userId,
        collectorUsername: userSession?.username || currentUserName,
        collectorName: currentUserName,
        alertType: 'gps_location_saved',
        title: `📍 Ubicación GPS capturada en sitio (${sale.customerName || 'Cliente'})`,
        message: `${currentUserName} registró la dirección GPS del cliente en ${payload.addressOrRoute} [Coordenadas: ${payload.lat.toFixed(
          6
        )}, ${payload.lng.toFixed(6)}]`,
        gpsLat: payload.lat,
        gpsLng: payload.lng,
        timestamp: now.getTime(),
        dateFormatted: dateStr,
        status: 'unread',
      };
      nextAlerts.unshift(gpsAlert);
    }

    await onSavePOSFinanceData({
      ...posFinanceData,
      creditAccountControls: {
        ...creditAccountControls,
        [sale.id]: updatedMeta,
      },
      routeCollectorAlerts: nextAlerts.slice(0, 150),
      updatedAt: now.getTime(),
    });

    showToast(
      `¡Dirección y punto GPS guardados para ${sale.customerName || 'Cliente'}!`,
      'success'
    );
  };

  const handleCaptureInlineGpsForField = async (target: 'control' | 'new_debt') => {
    setIsCapturingInlineGps(true);
    try {
      const pos = await captureDeviceGpsLocation();
      const geo = await reverseGeocodeCoordinates(pos.lat, pos.lng);
      const label = geo.plusCode
        ? `${geo.formattedAddress} (${geo.plusCode})`
        : geo.formattedAddress;
      if (target === 'control') {
        setCtrlCustomerAddressOrRoute(label);
        if (selectedSaleForControl) {
          await handleSaveCustomerGpsAddress(selectedSaleForControl, {
            addressOrRoute: label,
            lat: pos.lat,
            lng: pos.lng,
            accuracy: pos.accuracy,
            formattedAddress: geo.formattedAddress,
            plusCode: geo.plusCode,
          });
        }
      } else {
        setNewDebtCustomerAddress(label);
        setNewDebtGpsCoords({
          lat: pos.lat,
          lng: pos.lng,
          accuracy: pos.accuracy,
          formattedAddress: geo.formattedAddress,
          plusCode: geo.plusCode,
        });
        showToast(
          `📍 Dirección GPS detectada: ${geo.formattedAddress} (±${pos.accuracy}m)`,
          'success'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'No se pudo obtener el GPS actual.', 'warning');
    } finally {
      setIsCapturingInlineGps(false);
    }
  };

  const recordCollectionNoticeLog = async (
    sale: SaleRecord,
    type: CreditCollectionNoticeLog['noticeType'],
    channel: CreditCollectionNoticeLog['channel'],
    noteText: string
  ) => {
    const now = new Date();
    const dateStr = now.toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const newNotice: CreditCollectionNoticeLog = {
      id: `ntc_${Date.now()}`,
      timestamp: now.getTime(),
      dateFormatted: dateStr,
      date: dateStr,
      noticeType: type,
      type,
      channel,
      sentBy: currentUserName,
      notes: noteText,
      note: noteText,
    };

    const existingMeta = creditAccountControls[sale.id] || { saleId: sale.id };
    const prevNotices = existingMeta.notices || [];
    const updatedMeta: CreditAccountControlMeta = {
      ...existingMeta,
      saleId: sale.id,
      lastNoticeAt: now.getTime(),
      lastNoticeTimestamp: now.getTime(),
      lastNoticeDate: dateStr,
      lastNoticeType:
        type === 'overdue'
          ? 'Cobro Vencido'
          : type === 'due_today'
          ? 'Día de Abono Hoy'
          : type === 'preventive'
          ? 'Recordatorio Preventivo'
          : 'Estado de Cuenta',
      noticeCount: (existingMeta.noticeCount ?? prevNotices.length) + 1,
      notices: [newNotice, ...prevNotices].slice(0, 40),
    };

    await onSavePOSFinanceData({
      ...posFinanceData,
      creditAccountControls: {
        ...creditAccountControls,
        [sale.id]: updatedMeta,
      },
      updatedAt: Date.now(),
    });
  };

  const handleSubmitCreditAbone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForAbone) return;

    const currentBal =
      selectedSaleForAbone.balanceDue !== undefined
        ? Number(selectedSaleForAbone.balanceDue)
        : Math.max(
            0,
            Number(selectedSaleForAbone.total) - Number(selectedSaleForAbone.amountPaid || 0)
          );

    const amt = parseFloat(aboneAmount) || 0;
    if (amt <= 0 || amt > currentBal + 0.05) {
      showToast(`Ingresa un abono válido (máximo L. ${currentBal.toFixed(2)})`, 'warning');
      return;
    }

    setIsSubmittingAbone(true);
    try {
      const now = new Date();
      const useHistoricalAbone = isAdminSession && aboneIsHistorical;
      const aboneTs = useHistoricalAbone
        ? parseIsoDateToNoonMs(aboneCustomDate, 7)
        : now.getTime();
      const dateStr = useHistoricalAbone
        ? formatHistoricalDateEs(aboneTs)
        : now.toLocaleString('es-HN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
      const newAbone: CreditPaymentAbone = {
        id: `abn_${Date.now()}`,
        amount: Math.min(currentBal, amt),
        paymentMethod: aboneMethod,
        timestamp: aboneTs,
        date: dateStr,
        receivedBy: currentUserName,
        notes:
          aboneNotes.trim() ||
          (useHistoricalAbone ? 'Abono histórico anterior a la app' : ''),
        ...(useHistoricalAbone ? { isHistoricalPreApp: true } : {}),
      };

      const analyticsBefore = getSaleCreditAnalytics(selectedSaleForAbone);
      const updatedSale = await onRecordCreditPayment(selectedSaleForAbone, newAbone);

      // Update nextPaymentDate (auto-calculated by frequency if not manually set) or clear if paid in full
      const newRemainingBalance = updatedSale.balanceDue ?? Math.max(0, currentBal - newAbone.amount);
      const existingMeta = creditAccountControls[selectedSaleForAbone.id] || {
        saleId: selectedSaleForAbone.id,
      };
      const resolvedNextPaymentDate =
        newRemainingBalance <= 0.01
          ? undefined
          : useHistoricalAbone
          ? aboneNextDate.trim() || analyticsBefore.effectiveNextDate || existingMeta.nextPaymentDate
          : aboneNextDate.trim() ||
            (routeCollectorConfig.autoCalculateNextDateOnAbone !== false
              ? calculateNextDateByFrequency(
                  existingMeta.paymentFrequency,
                  analyticsBefore.effectiveNextDate
                )
              : existingMeta.nextPaymentDate);

      const updatedMeta: CreditAccountControlMeta = {
        ...existingMeta,
        saleId: selectedSaleForAbone.id,
        nextPaymentDate: resolvedNextPaymentDate,
      };

      const nextAlerts = [...routeCollectorAlerts];
      if (!isAdminSession && routeCollectorConfig.notifyAdminOnEveryAbone !== false) {
        nextAlerts.unshift({
          id: `ralert_${Date.now()}`,
          saleId: selectedSaleForAbone.id,
          saleNumber: selectedSaleForAbone.saleNumber,
          customerName: selectedSaleForAbone.customerName || 'Cliente',
          customerPhone: selectedSaleForAbone.customerPhone,
          collectorId: userSession?.userId,
          collectorUsername: userSession?.username || 'cobrador',
          collectorName: currentUserName,
          alertType: 'abono_collected',
          title: `💵 Abono cobrado en ruta: +L. ${newAbone.amount.toFixed(2)}`,
          message: `${currentUserName} registró un abono de L. ${newAbone.amount.toFixed(2)} (${
            aboneMethod === 'cash'
              ? 'Efectivo'
              : aboneMethod === 'transfer'
              ? 'Transferencia'
              : 'Tarjeta'
          }) de ${selectedSaleForAbone.customerName || 'Cliente'}. Nuevo saldo: L. ${newRemainingBalance.toFixed(2)}.${
            resolvedNextPaymentDate ? ` Próximo cobro programado: ${resolvedNextPaymentDate}.` : ' ¡Cuenta liquidada!'
          }`,
          amountCollected: newAbone.amount,
          scheduledNextDate: resolvedNextPaymentDate,
          timestamp: now.getTime(),
          dateFormatted: dateStr,
          status: 'unread',
        });
      }

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: {
          ...creditAccountControls,
          [selectedSaleForAbone.id]: updatedMeta,
        },
        routeCollectorAlerts: nextAlerts.slice(0, 300),
        updatedAt: Date.now(),
      });

      const newPaidTotal = (Number(selectedSaleForAbone.amountPaid) || 0) + newAbone.amount;
      const crossedIntoProfit =
        canViewCostsAndProfits &&
        newRemainingBalance > 0.01 &&
        newPaidTotal >= analyticsBefore.totalCost - 0.01 &&
        analyticsBefore.totalCost > 0;

      setSelectedSaleForAbone(null);
      setAboneAmount('');
      setAboneNotes('');
      setAboneNextDate('');
      setAboneIsHistorical(false);
      if (newRemainingBalance <= 0.01) {
        setCancelledInvoiceSaleForModal(updatedSale);
      }
      showToast(
        newRemainingBalance <= 0.01
          ? `¡Cuenta de ${updatedSale.customerName} cancelada al 100%! Factura de Cancelado lista para entregar.`
          : crossedIntoProfit
          ? `Abono registrado. ¡Precio Costo (L. ${analyticsBefore.totalCost.toFixed(2)}) 100% recuperado! Los L. ${newRemainingBalance.toFixed(2)} que restan son 100% GANANCIA.`
          : `${useHistoricalAbone ? 'Abono histórico' : 'Abono'} de L. ${newAbone.amount.toFixed(2)} registrado. Nuevo saldo: L. ${newRemainingBalance.toFixed(2)}${
              resolvedNextPaymentDate ? ` • Próximo cobro: ${resolvedNextPaymentDate}` : ''
            }`,
        'success'
      );
    } finally {
      setIsSubmittingAbone(false);
    }
  };

  const openSettleCreditModal = (sale: SaleRecord) => {
    const analytics = getSaleCreditAnalytics(sale);
    const saleTs = Number(sale.timestamp) || Date.now();
    const daysElapsed = Math.max(0, Math.floor((Date.now() - saleTs) / 86400000));
    const isWithin3Months = daysElapsed <= 92;

    setSettlePaidWithin3Months(isWithin3Months);
    if (isWithin3Months) {
      const cashTarget = Number(sale.cashPriceTotal) || 0;
      if (cashTarget > 0) {
        const cashRemaining = Math.max(0, Number((cashTarget - analytics.paid).toFixed(2)));
        setSettlePayoffInput(
          cashRemaining < analytics.balanceDue
            ? cashRemaining.toFixed(2)
            : '0.00'
        );
      } else {
        setSettlePayoffInput('0.00');
      }
    } else {
      setSettlePayoffInput(analytics.balanceDue.toFixed(2));
    }
    setSettleMethod('cash');
    setSettleNotes('');
    setSelectedSaleForSettle(sale);
  };

  const handleConfirmSettleCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForSettle) return;
    if (!onUpdateSale) {
      showToast('No se pudo actualizar la cuenta de crédito en este momento.', 'error');
      return;
    }

    const currentTotal = Number(selectedSaleForSettle.total) || 0;
    const currentPaid = Number(selectedSaleForSettle.amountPaid) || 0;
    const currentBal =
      selectedSaleForSettle.balanceDue !== undefined
        ? Number(selectedSaleForSettle.balanceDue)
        : Math.max(0, Number((currentTotal - currentPaid).toFixed(2)));

    if (currentBal <= 0.01) {
      showToast('Esta cuenta de crédito ya se encuentra liquidada.', 'info');
      setSelectedSaleForSettle(null);
      return;
    }

    const parsedPayoff =
      settlePayoffInput.trim() === '' ? 0 : parseFloat(settlePayoffInput);
    if (!Number.isFinite(parsedPayoff) || parsedPayoff < 0 || parsedPayoff > currentBal + 0.05) {
      showToast(
        `Ingresa un monto final válido entre L. 0.00 y L. ${currentBal.toFixed(2)}`,
        'warning'
      );
      return;
    }

    const payoffToday = Math.min(currentBal, Number(parsedPayoff.toFixed(2)));
    const discountAmount = Math.max(0, Number((currentBal - payoffToday).toFixed(2)));

    if (!settlePaidWithin3Months && discountAmount > 0.01) {
      showToast(
        'Activa "Pagado en 3 meses" para dejar el saldo restante como descuento, o ingresa el saldo completo.',
        'warning'
      );
      return;
    }

    setIsSubmittingSettle(true);
    try {
      const now = new Date();
      const dateStr = now.toLocaleString('es-HN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const saleTs = Number(selectedSaleForSettle.timestamp) || now.getTime();
      const daysElapsed = Math.max(0, Math.floor((now.getTime() - saleTs) / 86400000));

      const nextPayments: CreditPaymentAbone[] = [
        ...(selectedSaleForSettle.creditPayments || []),
      ];
      if (payoffToday > 0.005) {
        nextPayments.push({
          id: `abn_fin_${now.getTime()}`,
          amount: payoffToday,
          paymentMethod: settleMethod,
          timestamp: now.getTime(),
          date: dateStr,
          receivedBy: currentUserName,
          notes: settleNotes.trim()
            ? `Finiquito${settlePaidWithin3Months ? ' (3 meses)' : ''}: ${settleNotes.trim()}`
            : settlePaidWithin3Months && discountAmount > 0
            ? `Pago final de finiquito (3 meses) · Desc. L. ${discountAmount.toFixed(2)}`
            : 'Pago final de finiquito de crédito',
        });
      }

      const nextDiscount = Number(
        ((Number(selectedSaleForSettle.discount) || 0) + discountAmount).toFixed(2)
      );
      const nextTotal = Math.max(0, Number((currentTotal - discountAmount).toFixed(2)));
      const nextAmountPaid = Number((currentPaid + payoffToday).toFixed(2));

      const settlementInfo: CreditSettlementInfo = {
        settledAt: now.getTime(),
        settledDate: dateStr,
        settledBy: currentUserName,
        settledByRole: userSession?.role || 'admin',
        paidWithin3Months: settlePaidWithin3Months,
        daysElapsed,
        originalCreditTotal: currentTotal,
        finalPayoffAmount: payoffToday,
        discountAmount,
        totalCollectedFinal: nextAmountPaid,
        ...(settleNotes.trim() ? { notes: settleNotes.trim() } : {}),
      };

      const updatedSale: SaleRecord = {
        ...selectedSaleForSettle,
        discount: nextDiscount,
        total: nextTotal,
        amountPaid: nextAmountPaid,
        balanceDue: 0,
        creditStatus: 'paid',
        creditPayments: nextPayments,
        creditSettlement: settlementInfo,
      };

      await onUpdateSale(selectedSaleForSettle, updatedSale);

      const existingMeta = creditAccountControls[selectedSaleForSettle.id] || {
        saleId: selectedSaleForSettle.id,
      };
      const updatedMeta: CreditAccountControlMeta = {
        ...existingMeta,
        saleId: selectedSaleForSettle.id,
        nextPaymentDate: undefined,
      };

      const nextAlerts = [...routeCollectorAlerts];
      if (!isAdminSession) {
        nextAlerts.unshift({
          id: `ralert_fin_${now.getTime()}`,
          saleId: selectedSaleForSettle.id,
          saleNumber: selectedSaleForSettle.saleNumber,
          customerName: selectedSaleForSettle.customerName || 'Cliente',
          customerPhone: selectedSaleForSettle.customerPhone,
          collectorId: userSession?.userId,
          collectorUsername: userSession?.username || 'cobrador',
          collectorName: currentUserName,
          alertType: 'abono_collected',
          title: settlePaidWithin3Months
            ? `🏁 Crédito finiquitado (3 meses) · Desc. L. ${discountAmount.toFixed(2)}`
            : `🏁 Crédito finiquitado en ruta`,
          message: `${currentUserName} dio por terminado el crédito de ${
            selectedSaleForSettle.customerName || 'Cliente'
          } (${selectedSaleForSettle.saleNumber}). Pago final hoy: L. ${payoffToday.toFixed(2)}${
            discountAmount > 0
              ? ` · Descuento aplicado (saldo restante): L. ${discountAmount.toFixed(2)}`
              : ''
          }. Total cobrado final: L. ${nextAmountPaid.toFixed(2)}.`,
          amountCollected: payoffToday,
          timestamp: now.getTime(),
          dateFormatted: dateStr,
          status: 'unread',
        });
      }

      await onSavePOSFinanceData({
        ...posFinanceData,
        creditAccountControls: {
          ...creditAccountControls,
          [selectedSaleForSettle.id]: updatedMeta,
        },
        routeCollectorAlerts: nextAlerts.slice(0, 300),
        updatedAt: Date.now(),
      });

      const settledCustomer = selectedSaleForSettle.customerName || 'Cliente';
      setSelectedSaleForSettle(null);
      setSettlePayoffInput('');
      setSettleNotes('');
      setCancelledInvoiceSaleForModal(updatedSale);
      showToast(
        discountAmount > 0
          ? `¡Crédito de ${settledCustomer} cancelado${
              settlePaidWithin3Months ? ' (pago en 3 meses)' : ''
            }! Factura de Cancelado lista · Desc. aplicado: L. ${discountAmount.toFixed(2)}.`
          : `¡Crédito de ${settledCustomer} cancelado al 100% (L. ${payoffToday.toFixed(
              2
            )})! Factura de Cancelado lista.`,
        'success'
      );
    } catch (err) {
      console.error('Error al finiquitar crédito:', err);
      showToast('No se pudo finiquitar el crédito. Intenta nuevamente.', 'error');
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  const handleSendCancelledInvoiceWhatsApp = (sale: SaleRecord) => {
    const paid = Number(sale.amountPaid) || Number(sale.total) || 0;
    const storeTitle = (storeSettings.storeName || 'NUESTRA TIENDA').toUpperCase();
    const cancelledDate = getCreditCancellationDateLabel(sale);
    const settlement = sale.creditSettlement;
    const discountAmt = Number(settlement?.discountAmount || 0);
    const originalTotal = Number(settlement?.originalCreditTotal ?? sale.total) || 0;

    let msg = `✅ *FACTURA DE CANCELACIÓN DE CRÉDITO — CANCELADO*\n`;
    msg += `*${storeTitle}*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👤 *Cliente:* ${sale.customerName || 'Estimado Cliente'}\n`;
    msg += `📄 *Factura N°:* ${sale.saleNumber}\n`;
    msg += `📅 *Fecha de Compra:* ${sale.date}\n`;
    msg += `🏁 *Fecha de Cancelación:* ${cancelledDate}\n`;
    msg += `\n🛍️ *Artículos Cancelados:*\n`;
    (sale.items || []).forEach((it) => {
      msg += `• ${it.quantity}x ${it.name} — L. ${it.subtotal.toFixed(2)}\n`;
    });
    if ((sale.creditPayments || []).length > 0) {
      msg += `\n📋 *Historial de Abonos (${sale.creditPayments!.length}):*\n`;
      sale.creditPayments!.forEach((cp, idx) => {
        msg += `  ${idx + 1}. ${cp.date} — L. ${cp.amount.toFixed(2)}\n`;
      });
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if (discountAmt > 0) {
      msg += `💰 *Total Crédito Original:* L. ${originalTotal.toFixed(2)}\n`;
      msg += `🎁 *Descuento Finiquito${settlement?.paidWithin3Months ? ' (3 meses)' : ''}:* - L. ${discountAmt.toFixed(2)}\n`;
      msg += `🧾 *Total Final Acordado:* L. ${sale.total.toFixed(2)}\n`;
    } else {
      msg += `💰 *Total Factura:* L. ${sale.total.toFixed(2)}\n`;
    }
    msg += `✅ *Total Pagado:* L. ${paid.toFixed(2)}\n`;
    msg += `🟢 *SALDO PENDIENTE:* *L. 0.00 (CANCELADO)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `Se hace constar que su cuenta de crédito queda cancelada en su totalidad. ¡Gracias por su puntualidad y confianza!`;

    void recordCollectionNoticeLog(
      sale,
      'statement',
      'whatsapp',
      `Factura de Cancelado enviada por WhatsApp (${cancelledDate})`
    );

    const rawPhone = (sale.customerPhone || '').replace(/\D/g, '');
    const finalPhone = rawPhone.length === 8 ? `504${rawPhone}` : rawPhone;
    const url = finalPhone
      ? `https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSendCreditReminderWhatsApp = (
    sale: SaleRecord,
    templateType: CreditCollectionNoticeLog['noticeType'] = 'statement'
  ) => {
    const a = getSaleCreditAnalytics(sale);
    const bal = a.balanceDue;
    if (templateType === 'statement' && bal <= 0.01) {
      handleSendCancelledInvoiceWhatsApp(sale);
      return;
    }
    const paid = a.paid;
    const storeTitle = (storeSettings.storeName || 'NUESTRA TIENDA').toUpperCase();
    const quotaText =
      a.controlMeta?.installmentAmount && a.controlMeta.installmentAmount > 0
        ? `L. ${a.controlMeta.installmentAmount.toFixed(2)}`
        : null;

    let msg = `👋 Hola *${sale.customerName || 'Estimado Cliente'}*, le saludamos cordialmente de *${storeTitle}*.\n\n`;

    if (templateType === 'overdue') {
      msg += `🚨 *AVISO DE COBRO DE ABONO PENDIENTE*\n`;
      msg += `Le recordamos que su fecha programada de abono (${a.effectiveNextDate || 'vencida'}) se encuentra pendiente de pago.\n`;
      if (quotaText) {
        msg += `💳 *Cuota / Abono acordado:* *${quotaText}*\n`;
      }
      msg += `\n`;
    } else if (templateType === 'due_today') {
      msg += `🔔 *RECORDATORIO: HOY CORRESPONDE SU ABONO*\n`;
      msg += `Le recordamos amablemente que el día de hoy (${a.effectiveNextDate || 'Hoy'}) está programado su abono a cuenta.\n`;
      if (quotaText) {
        msg += `💳 *Cuota / Abono acordado:* *${quotaText}*\n`;
      }
      msg += `\n`;
    } else if (templateType === 'preventive') {
      msg += `📅 *RECORDATORIO PREVENTIVO DE PRÓXIMO ABONO*\n`;
      if (a.effectiveNextDate) {
        msg += `Le recordamos que su próximo abono está programado para el día *${a.effectiveNextDate}*.\n`;
      }
      if (quotaText) {
        msg += `💳 *Cuota sugerida:* *${quotaText}*\n`;
      }
      msg += `\n`;
    } else {
      msg += `Le compartimos el estado de cuenta actualizado de su compra al crédito:\n`;
    }

    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📄 *Factura / Ticket:* ${sale.saleNumber}\n`;
    msg += `📅 *Fecha de Compra:* ${sale.date}\n`;
    if (a.effectiveNextDate) {
      msg += `⏰ *Próximo Abono / Vencimiento:* ${a.effectiveNextDate}\n`;
    }
    msg += `\n🛍️ *Detalle de Artículos:*\n`;
    (sale.items || []).forEach((it) => {
      msg += `• ${it.quantity}x ${it.name} — L. ${it.subtotal.toFixed(2)}\n`;
    });
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if (sale.creditSettlement && sale.creditSettlement.discountAmount > 0) {
      msg += `💰 *Total Crédito Original:* L. ${sale.creditSettlement.originalCreditTotal.toFixed(2)}\n`;
      msg += `🎁 *Descuento Finiquito${
        sale.creditSettlement.paidWithin3Months ? ' (Pago 3 meses)' : ''
      }:* - L. ${sale.creditSettlement.discountAmount.toFixed(2)}\n`;
      msg += `🧾 *Total Final con Descuento:* L. ${sale.total.toFixed(2)}\n`;
    } else {
      msg += `💰 *Total Factura:* L. ${sale.total.toFixed(2)}\n`;
    }
    msg += `✅ *Total Abonado:* L. ${paid.toFixed(2)}\n`;
    msg += `📌 *SALDO PENDIENTE:* *L. ${bal.toFixed(2)}*${
      sale.creditSettlement ? ' *(CRÉDITO FINIQUITADO)*' : ''
    }\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if ((sale.creditPayments || []).length > 0) {
      msg += `📋 *Historial de Abonos:*\n`;
      sale.creditPayments!.forEach((cp) => {
        msg += `  • ${cp.date}: L. ${cp.amount.toFixed(2)}\n`;
      });
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    }
    msg += `Agradecemos su puntualidad y preferencia. ✨`;

    // Record the notice automatically in Firestore
    const noteLabel =
      templateType === 'overdue'
        ? `Aviso de cobro vencido enviado por WhatsApp (Saldo: L. ${bal.toFixed(2)})`
        : templateType === 'due_today'
        ? `Aviso de abono del día de hoy enviado por WhatsApp`
        : templateType === 'preventive'
        ? `Recordatorio preventivo de abono enviado por WhatsApp`
        : `Estado de cuenta enviado por WhatsApp`;

    void recordCollectionNoticeLog(sale, templateType, 'whatsapp', noteLabel);

    const rawPhone = (sale.customerPhone || '').replace(/\D/g, '');
    const finalPhone = rawPhone.length === 8 ? `504${rawPhone}` : rawPhone;
    const url = finalPhone
      ? `https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // ==================== 3. OPERATING EXPENSES & NET PROFIT STATE ====================
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Alquiler');
  const [expDescription, setExpDescription] = useState<string>('');
  const [expAmount, setExpAmount] = useState<string>('');
  const [expPaymentMethod, setExpPaymentMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [expDate, setExpDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [expPeriodFilter, setExpPeriodFilter] = useState<'month' | 'today' | 'week' | 'all'>('month');
  const [isSavingExpense, setIsSavingExpense] = useState<boolean>(false);

  const financialStatement = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const matchesPeriod = (ts: number) => {
      if (expPeriodFilter === 'today') return ts >= startOfToday;
      if (expPeriodFilter === 'week') return ts >= startOfWeek;
      if (expPeriodFilter === 'month') return ts >= startOfMonth;
      return true;
    };

    let grossSalesRevenue = 0;
    let totalCostOfGoods = 0;
    let salesCount = 0;

    sales.forEach((s) => {
      if (s.status !== 'completed' || s.isHistoricalPreApp || !matchesPeriod(s.timestamp || 0)) return;
      salesCount += 1;
      const netRev = Math.max(
        0,
        (Number(s.subtotal) || Number(s.total) || 0) -
          (Number(s.discount) || 0) +
          (Number(s.shippingFee) || 0)
      );
      grossSalesRevenue += netRev;
      totalCostOfGoods += Number(s.shippingCost) || 0;
      (s.items || []).forEach((it) => {
        const unitCost =
          Number(it.cost) || inventoryCostMap.get((it.code || '').trim().toLowerCase()) || 0;
        totalCostOfGoods += unitCost * (Number(it.quantity) || 0);
      });
    });

    const filteredExpenses = expenses.filter((e) => matchesPeriod(e.timestamp || 0));
    const totalOperatingExpenses = filteredExpenses.reduce(
      (sum, e) => sum + (Number(e.amount) || 0),
      0
    );

    const grossProfit = grossSalesRevenue - totalCostOfGoods;
    const netFreeProfit = grossProfit - totalOperatingExpenses;
    const netMarginPct = grossSalesRevenue > 0 ? (netFreeProfit / grossSalesRevenue) * 100 : 0;

    const byCategory: Record<string, number> = {};
    filteredExpenses.forEach((e) => {
      byCategory[e.category] = (byCategory[e.category] || 0) + (Number(e.amount) || 0);
    });

    return {
      grossSalesRevenue,
      totalCostOfGoods,
      grossProfit,
      totalOperatingExpenses,
      netFreeProfit,
      netMarginPct,
      salesCount,
      filteredExpenses,
      byCategory,
    };
  }, [sales, expenses, expPeriodFilter, inventoryCostMap]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount) || 0;
    if (amt <= 0) {
      showToast('Ingresa un monto válido para el gasto', 'warning');
      return;
    }
    if (!expDescription.trim()) {
      showToast('Ingresa una descripción para el gasto operativo', 'warning');
      return;
    }

    setIsSavingExpense(true);
    try {
      const parsedTs = expDate ? new Date(`${expDate}T12:00:00`).getTime() : Date.now();
      const newExp: StoreExpenseRecord = {
        id: `exp_${Date.now()}`,
        companyId: posFinanceData.companyId,
        date: expDate || new Date().toISOString().slice(0, 10),
        timestamp: Number.isNaN(parsedTs) ? Date.now() : parsedTs,
        category: expCategory,
        description: expDescription.trim(),
        amount: amt,
        paymentMethod: expPaymentMethod,
        registeredBy: currentUserName,
      };

      await onSavePOSFinanceData({
        ...posFinanceData,
        expenses: [newExp, ...expenses],
        updatedAt: Date.now(),
      });

      setExpDescription('');
      setExpAmount('');
      showToast(`Gasto operativo de L. ${amt.toFixed(2)} (${expCategory}) registrado`, 'success');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    const updated = expenses.filter((e) => e.id !== expenseId);
    await onSavePOSFinanceData({
      ...posFinanceData,
      expenses: updated,
      updatedAt: Date.now(),
    });
    showToast('Registro de gasto eliminado', 'info');
  };

  // ==================== 4. LOYALTY PROGRAM / CLIENTES FRECUENTES STATE ====================
  const loyaltyConfig: LoyaltyProgramConfig = useMemo(
    () => ({
      enabled: posFinanceData.loyaltyConfig?.enabled !== false,
      amountPerPoint: Math.max(1, Number(posFinanceData.loyaltyConfig?.amountPerPoint) || 100),
      pointsEarnedPerStep: Math.max(
        1,
        Number(posFinanceData.loyaltyConfig?.pointsEarnedPerStep) || 1
      ),
      lempirasPerPointRedeem: Math.max(
        0.1,
        Number(posFinanceData.loyaltyConfig?.lempirasPerPointRedeem) || 5
      ),
      minPointsToRedeem: Math.max(1, Number(posFinanceData.loyaltyConfig?.minPointsToRedeem) || 5),
      welcomeBonusPoints: Math.max(
        0,
        Number(posFinanceData.loyaltyConfig?.welcomeBonusPoints) || 0
      ),
    }),
    [posFinanceData.loyaltyConfig]
  );

  const loyaltyCustomers: LoyaltyCustomerProfile[] = useMemo(
    () =>
      (posFinanceData.loyaltyCustomers || []).slice().sort((a, b) => {
        if (b.currentPoints !== a.currentPoints) return b.currentPoints - a.currentPoints;
        return (b.totalPurchasesAmount || 0) - (a.totalPurchasesAmount || 0);
      }),
    [posFinanceData.loyaltyCustomers]
  );

  const [loyaltySearch, setLoyaltySearch] = useState<string>('');
  const [loyaltyTierFilter, setLoyaltyTierFilter] = useState<
    'all' | 'redeemable' | 'diamond' | 'gold' | 'silver' | 'bronze'
  >('all');
  const [showLoyaltyConfigModal, setShowLoyaltyConfigModal] = useState<boolean>(false);
  const [cfgEnabled, setCfgEnabled] = useState<boolean>(loyaltyConfig.enabled);
  const [cfgAmountPerPoint, setCfgAmountPerPoint] = useState<string>(
    String(loyaltyConfig.amountPerPoint)
  );
  const [cfgPointsPerStep, setCfgPointsPerStep] = useState<string>(
    String(loyaltyConfig.pointsEarnedPerStep)
  );
  const [cfgLempirasPerPoint, setCfgLempirasPerPoint] = useState<string>(
    String(loyaltyConfig.lempirasPerPointRedeem)
  );
  const [cfgMinRedeem, setCfgMinRedeem] = useState<string>(String(loyaltyConfig.minPointsToRedeem));
  const [cfgWelcomeBonus, setCfgWelcomeBonus] = useState<string>(
    String(loyaltyConfig.welcomeBonusPoints)
  );

  // Customer Create/Edit Modal State
  const [isLoyaltyCustomerModalOpen, setIsLoyaltyCustomerModalOpen] = useState<boolean>(false);
  const [editingLoyaltyCustomer, setEditingLoyaltyCustomer] =
    useState<LoyaltyCustomerProfile | null>(null);
  const [custFormName, setCustFormName] = useState<string>('');
  const [custFormPhone, setCustFormPhone] = useState<string>('');
  const [custFormRtn, setCustFormRtn] = useState<string>('');
  const [custFormBirthday, setCustFormBirthday] = useState<string>('');
  const [custFormNotes, setCustFormNotes] = useState<string>('');
  const [custFormInitialPoints, setCustFormInitialPoints] = useState<string>('');

  // Manual Points Adjustment Modal State
  const [customerForPointsAdjust, setCustomerForPointsAdjust] =
    useState<LoyaltyCustomerProfile | null>(null);
  const [adjustMode, setAdjustMode] = useState<'bonus' | 'redeem'>('bonus');
  const [adjustPointsInput, setAdjustPointsInput] = useState<string>('');
  const [adjustReasonInput, setAdjustReasonInput] = useState<string>('');

  // Customer History Modal State
  const [customerForHistoryModal, setCustomerForHistoryModal] =
    useState<LoyaltyCustomerProfile | null>(null);

  const getCustomerVipTier = (totalSpent: number) => {
    if (totalSpent >= 15000) {
      return {
        id: 'diamond' as const,
        label: 'Diamante VIP',
        badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
        cardGradient: 'from-indigo-900 via-purple-900 to-slate-900',
        nextTierLabel: 'Nivel Máximo Alcanzado',
        amountToNext: 0,
      };
    }
    if (totalSpent >= 7500) {
      return {
        id: 'gold' as const,
        label: 'Oro VIP',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
        cardGradient: 'from-amber-700 via-yellow-800 to-slate-900',
        nextTierLabel: 'Diamante VIP',
        amountToNext: Math.max(0, 15000 - totalSpent),
      };
    }
    if (totalSpent >= 2500) {
      return {
        id: 'silver' as const,
        label: 'Plata',
        badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
        cardGradient: 'from-slate-700 via-slate-800 to-slate-950',
        nextTierLabel: 'Oro VIP',
        amountToNext: Math.max(0, 7500 - totalSpent),
      };
    }
    return {
      id: 'bronze' as const,
      label: 'Bronce',
      badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
      cardGradient: 'from-emerald-800 via-teal-900 to-slate-950',
      nextTierLabel: 'Plata',
      amountToNext: Math.max(0, 2500 - totalSpent),
    };
  };

  const filteredLoyaltyCustomers = useMemo(() => {
    const q = loyaltySearch.trim().toLowerCase();
    return loyaltyCustomers.filter((c) => {
      const tier = getCustomerVipTier(c.totalPurchasesAmount || 0);
      if (loyaltyTierFilter === 'redeemable' && c.currentPoints < loyaltyConfig.minPointsToRedeem) {
        return false;
      }
      if (
        loyaltyTierFilter !== 'all' &&
        loyaltyTierFilter !== 'redeemable' &&
        tier.id !== loyaltyTierFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        (c.rtn || '').toLowerCase().includes(q)
      );
    });
  }, [loyaltyCustomers, loyaltySearch, loyaltyTierFilter, loyaltyConfig.minPointsToRedeem]);

  const loyaltyStats = useMemo(() => {
    let totalActivePoints = 0;
    let totalRedeemedPoints = 0;
    let totalPurchasesVip = 0;
    let redeemableCustomersCount = 0;

    loyaltyCustomers.forEach((c) => {
      totalActivePoints += Number(c.currentPoints) || 0;
      totalRedeemedPoints += Number(c.totalPointsRedeemed) || 0;
      totalPurchasesVip += Number(c.totalPurchasesAmount) || 0;
      if ((Number(c.currentPoints) || 0) >= loyaltyConfig.minPointsToRedeem) {
        redeemableCustomersCount += 1;
      }
    });

    return {
      totalCustomers: loyaltyCustomers.length,
      totalActivePoints,
      totalActiveLempirasValue: totalActivePoints * loyaltyConfig.lempirasPerPointRedeem,
      totalRedeemedPoints,
      totalRedeemedLempirasValue: totalRedeemedPoints * loyaltyConfig.lempirasPerPointRedeem,
      totalPurchasesVip,
      redeemableCustomersCount,
    };
  }, [loyaltyCustomers, loyaltyConfig]);

  const handleSaveLoyaltyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const updatedCfg: LoyaltyProgramConfig = {
      enabled: cfgEnabled,
      amountPerPoint: Math.max(1, parseFloat(cfgAmountPerPoint) || 100),
      pointsEarnedPerStep: Math.max(1, Math.round(parseFloat(cfgPointsPerStep) || 1)),
      lempirasPerPointRedeem: Math.max(0.1, parseFloat(cfgLempirasPerPoint) || 5),
      minPointsToRedeem: Math.max(1, Math.round(parseFloat(cfgMinRedeem) || 5)),
      welcomeBonusPoints: Math.max(0, Math.round(parseFloat(cfgWelcomeBonus) || 0)),
    };

    await onSavePOSFinanceData({
      ...posFinanceData,
      loyaltyConfig: updatedCfg,
      updatedAt: Date.now(),
    });
    setShowLoyaltyConfigModal(false);
    showToast('Configuración del Programa de Puntos guardada correctamente', 'success');
  };

  const openNewLoyaltyCustomerModal = () => {
    setEditingLoyaltyCustomer(null);
    setCustFormName('');
    setCustFormPhone('');
    setCustFormRtn('');
    setCustFormBirthday('');
    setCustFormNotes('');
    setCustFormInitialPoints(
      loyaltyConfig.welcomeBonusPoints > 0 ? String(loyaltyConfig.welcomeBonusPoints) : ''
    );
    setIsLoyaltyCustomerModalOpen(true);
  };

  const openEditLoyaltyCustomerModal = (cust: LoyaltyCustomerProfile) => {
    setEditingLoyaltyCustomer(cust);
    setCustFormName(cust.name);
    setCustFormPhone(cust.phone);
    setCustFormRtn(cust.rtn || '');
    setCustFormBirthday(cust.birthday || '');
    setCustFormNotes(cust.notes || '');
    setCustFormInitialPoints(String(cust.currentPoints || 0));
    setIsLoyaltyCustomerModalOpen(true);
  };

  const handleSaveLoyaltyCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = custFormName.trim();
    const cleanPhone = custFormPhone.trim();
    if (!cleanName) {
      showToast('Ingresa el nombre completo del cliente frecuente', 'warning');
      return;
    }
    if (!cleanPhone) {
      showToast('Ingresa el número de teléfono / WhatsApp para identificar sus puntos', 'warning');
      return;
    }

    const normalizedDigits = cleanPhone.replace(/\D/g, '');
    const duplicate = loyaltyCustomers.find(
      (c) =>
        c.id !== editingLoyaltyCustomer?.id &&
        normalizedDigits.length >= 7 &&
        c.phone.replace(/\D/g, '') === normalizedDigits
    );
    if (duplicate) {
      showToast(
        `Ya existe un cliente registrado con ese número (${duplicate.name} - ${duplicate.code})`,
        'warning'
      );
      return;
    }

    const now = Date.now();
    const dateFormatted = new Date(now).toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    if (editingLoyaltyCustomer) {
      const updatedList = loyaltyCustomers.map((c) =>
        c.id === editingLoyaltyCustomer.id
          ? {
              ...c,
              name: cleanName,
              phone: cleanPhone,
              rtn: custFormRtn.trim() || undefined,
              birthday: custFormBirthday.trim() || undefined,
              notes: custFormNotes.trim() || undefined,
              updatedAt: now,
            }
          : c
      );
      await onSavePOSFinanceData({
        ...posFinanceData,
        loyaltyCustomers: updatedList,
        updatedAt: now,
      });
      showToast(`Datos de ${cleanName} actualizados`, 'success');
    } else {
      const initialPts = Math.max(0, Math.round(parseFloat(custFormInitialPoints) || 0));
      const nextCodeNum = 1001 + loyaltyCustomers.length;
      const newCust: LoyaltyCustomerProfile = {
        id: `vip_${now}_${Math.random().toString(36).slice(2, 6)}`,
        code: `VIP-${nextCodeNum}`,
        name: cleanName,
        phone: cleanPhone,
        rtn: custFormRtn.trim() || undefined,
        birthday: custFormBirthday.trim() || undefined,
        notes: custFormNotes.trim() || undefined,
        currentPoints: initialPts,
        totalPointsEarned: initialPts,
        totalPointsRedeemed: 0,
        totalPurchasesAmount: 0,
        purchasesCount: 0,
        history:
          initialPts > 0
            ? [
                {
                  id: `log_${now}`,
                  timestamp: now,
                  dateFormatted,
                  type: 'bonus',
                  points: initialPts,
                  balanceAfter: initialPts,
                  notes: 'Bono de bienvenida al inscribirse al Club de Clientes Frecuentes',
                  registeredBy: currentUserName,
                },
              ]
            : [],
        createdAt: now,
        updatedAt: now,
      };

      await onSavePOSFinanceData({
        ...posFinanceData,
        loyaltyCustomers: [newCust, ...loyaltyCustomers],
        updatedAt: now,
      });
      showToast(
        `¡Tarjeta ${newCust.code} creada para ${cleanName}${
          initialPts > 0 ? ` con +${initialPts} pts de bienvenida` : ''
        }!`,
        'success'
      );
    }

    setIsLoyaltyCustomerModalOpen(false);
  };

  const handleDeleteLoyaltyCustomer = async (cust: LoyaltyCustomerProfile) => {
    const updatedList = loyaltyCustomers.filter((c) => c.id !== cust.id);
    await onSavePOSFinanceData({
      ...posFinanceData,
      loyaltyCustomers: updatedList,
      updatedAt: Date.now(),
    });
    showToast(`Cliente ${cust.name} eliminado del programa de puntos`, 'info');
  };

  const handleAdjustCustomerPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForPointsAdjust) return;
    const pts = Math.max(0, Math.round(parseFloat(adjustPointsInput) || 0));
    if (pts <= 0) {
      showToast('Ingresa una cantidad de puntos mayor a 0', 'warning');
      return;
    }
    if (adjustMode === 'redeem' && pts > customerForPointsAdjust.currentPoints) {
      showToast(
        `El cliente solo tiene ${customerForPointsAdjust.currentPoints} puntos disponibles`,
        'warning'
      );
      return;
    }

    const now = Date.now();
    const dateFormatted = new Date(now).toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const delta = adjustMode === 'bonus' ? pts : -pts;
    const newBalance = Math.max(0, (customerForPointsAdjust.currentPoints || 0) + delta);
    const logEntry: LoyaltyTransactionLog = {
      id: `log_${now}`,
      timestamp: now,
      dateFormatted,
      type: adjustMode === 'bonus' ? 'bonus' : 'redeem',
      points: delta,
      balanceAfter: newBalance,
      discountApplied:
        adjustMode === 'redeem' ? pts * loyaltyConfig.lempirasPerPointRedeem : undefined,
      notes:
        adjustReasonInput.trim() ||
        (adjustMode === 'bonus'
          ? 'Bono de puntos otorgado manualmente'
          : 'Canje manual de puntos en tienda'),
      registeredBy: currentUserName,
    };

    const updatedCustomers = loyaltyCustomers.map((c) =>
      c.id === customerForPointsAdjust.id
        ? {
            ...c,
            currentPoints: newBalance,
            totalPointsEarned:
              adjustMode === 'bonus' ? (c.totalPointsEarned || 0) + pts : c.totalPointsEarned || 0,
            totalPointsRedeemed:
              adjustMode === 'redeem'
                ? (c.totalPointsRedeemed || 0) + pts
                : c.totalPointsRedeemed || 0,
            history: [logEntry, ...(c.history || [])].slice(0, 80),
            updatedAt: now,
          }
        : c
    );

    await onSavePOSFinanceData({
      ...posFinanceData,
      loyaltyCustomers: updatedCustomers,
      updatedAt: now,
    });

    showToast(
      adjustMode === 'bonus'
        ? `¡+${pts} puntos acreditados a ${customerForPointsAdjust.name}! Nuevo saldo: ${newBalance} pts`
        : `¡${pts} puntos canjeados (-L. ${(pts * loyaltyConfig.lempirasPerPointRedeem).toFixed(2)}) para ${customerForPointsAdjust.name}!`,
      'success'
    );
    setCustomerForPointsAdjust(null);
    setAdjustPointsInput('');
    setAdjustReasonInput('');
  };

  // Sync past sales customers into Loyalty Directory with 1 click
  const handleSyncCustomersFromSalesHistory = async () => {
    const existingByPhone = new Set(
      loyaltyCustomers.map((c) => c.phone.replace(/\D/g, '')).filter((d) => d.length >= 7)
    );
    const existingByName = new Set(loyaltyCustomers.map((c) => c.name.trim().toLowerCase()));

    const grouped = new Map<
      string,
      {
        name: string;
        phone: string;
        rtn?: string;
        totalSpent: number;
        count: number;
      }
    >();

    sales.forEach((s) => {
      if (s.status !== 'completed') return;
      const rawName = (s.customerName || '').trim();
      const rawPhone = (s.customerPhone || '').trim();
      if (!rawName || rawName.toLowerCase() === 'consumidor final') return;

      const digits = rawPhone.replace(/\D/g, '');
      const key = digits.length >= 7 ? `tel_${digits}` : `name_${rawName.toLowerCase()}`;
      const prev = grouped.get(key);
      if (prev) {
        prev.totalSpent += Number(s.total) || 0;
        prev.count += 1;
        if (!prev.phone && rawPhone) prev.phone = rawPhone;
        if (!prev.rtn && s.customerRtn) prev.rtn = s.customerRtn;
      } else {
        grouped.set(key, {
          name: rawName,
          phone: rawPhone,
          rtn: s.customerRtn,
          totalSpent: Number(s.total) || 0,
          count: 1,
        });
      }
    });

    const newProfiles: LoyaltyCustomerProfile[] = [];
    const now = Date.now();
    const dateFormatted = new Date(now).toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    let seq = 1001 + loyaltyCustomers.length;
    grouped.forEach((item) => {
      const digits = item.phone.replace(/\D/g, '');
      if (digits.length >= 7 && existingByPhone.has(digits)) return;
      if (existingByName.has(item.name.toLowerCase())) return;

      const earnedPts =
        Math.floor(item.totalSpent / loyaltyConfig.amountPerPoint) *
        loyaltyConfig.pointsEarnedPerStep;

      newProfiles.push({
        id: `vip_${now}_${seq}`,
        code: `VIP-${seq}`,
        name: item.name,
        phone: item.phone || 'Sin teléfono',
        rtn: item.rtn,
        currentPoints: earnedPts,
        totalPointsEarned: earnedPts,
        totalPointsRedeemed: 0,
        totalPurchasesAmount: item.totalSpent,
        purchasesCount: item.count,
        history:
          earnedPts > 0
            ? [
                {
                  id: `log_sync_${seq}`,
                  timestamp: now,
                  dateFormatted,
                  type: 'earn',
                  points: earnedPts,
                  balanceAfter: earnedPts,
                  notes: `Puntos calculados de ${item.count} compra(s) en historial (L. ${item.totalSpent.toFixed(2)})`,
                  registeredBy: currentUserName,
                },
              ]
            : [],
        createdAt: now,
        updatedAt: now,
      });
      seq += 1;
    });

    if (newProfiles.length === 0) {
      showToast('Todos los clientes con nombre en tu historial de ventas ya están inscritos.', 'info');
      return;
    }

    await onSavePOSFinanceData({
      ...posFinanceData,
      loyaltyCustomers: [...newProfiles, ...loyaltyCustomers],
      updatedAt: now,
    });
    showToast(
      `¡Se importaron ${newProfiles.length} clientes frecuentes desde el historial de ventas con sus puntos acumulados!`,
      'success'
    );
  };

  const handleSendLoyaltyCardWhatsApp = (cust: LoyaltyCustomerProfile) => {
    const storeTitle = (storeSettings.storeName || 'NUESTRA TIENDA').toUpperCase();
    const tier = getCustomerVipTier(cust.totalPurchasesAmount || 0);
    const lempirasValue = (cust.currentPoints || 0) * loyaltyConfig.lempirasPerPointRedeem;
    const canRedeemNow = (cust.currentPoints || 0) >= loyaltyConfig.minPointsToRedeem;

    let msg = `🏆 *TARJETA DIGITAL DE CLIENTE FRECUENTE*\n`;
    msg += `✨ *${storeTitle}*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👤 *Titular:* ${cust.name}\n`;
    msg += `🪪 *Código VIP:* ${cust.code}\n`;
    msg += `⭐ *Nivel Actual:* ${tier.label}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🎁 *SALDO DE PUNTOS ACUMULADOS:*\n`;
    msg += `👉 *${cust.currentPoints} Puntos Disponibles*\n`;
    msg += `💵 *Equivalente en Descuento:* *L. ${lempirasValue.toFixed(2)}*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    if (canRedeemNow) {
      msg += `✅ *¡Tus puntos ya están listos para canjear!* Puedes usarlos como descuento directo en tu próxima compra.\n`;
    } else {
      const missingPts = Math.max(0, loyaltyConfig.minPointsToRedeem - (cust.currentPoints || 0));
      msg += `🎯 Te faltan solo *${missingPts} puntos* para poder canjear tu descuento en caja (Mínimo: ${loyaltyConfig.minPointsToRedeem} pts).\n`;
    }
    msg += `\n💡 *¿Cómo ganas más puntos?*\n`;
    msg += `Por cada *L. ${loyaltyConfig.amountPerPoint.toFixed(0)}* de compra acumulas *+${loyaltyConfig.pointsEarnedPerStep} punto(s)* automáticamente con tu número de teléfono.\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `¡Gracias por ser parte de nuestros clientes preferenciales! 🙌`;

    const cleanDigits = (cust.phone || '').replace(/\D/g, '');
    const finalPhone = cleanDigits.length === 8 ? `504${cleanDigits}` : cleanDigits;
    const url =
      finalPhone.length >= 8
        ? `https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast(`Enviando Tarjeta Digital VIP a ${cust.name} por WhatsApp...`, 'success');
  };

  // ==================== RENDER MODE 4: LOYALTY / CLIENTES FRECUENTES ====================
  if (mode === 'loyalty') {
    return (
      <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-32">
        <div className="w-full max-w-[1640px] mx-auto space-y-5">
        {/* Top Hero Banner */}
        <div className="p-4 sm:p-6 rounded-2xl bg-gradient-to-r from-amber-950 via-slate-900 to-indigo-950 text-white border border-amber-500/30 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0 shadow-inner">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950">
                  Fidelización VIP
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    loyaltyConfig.enabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {loyaltyConfig.enabled ? '● Programa Activo en Caja POS' : '○ Programa Pausado'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black mt-1">
                Tarjeta de Cliente Frecuente y Puntos Acumulados
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Regla actual: Cada{' '}
                <strong className="text-amber-300">
                  L. {loyaltyConfig.amountPerPoint.toFixed(0)}
                </strong>{' '}
                de compra suma{' '}
                <strong className="text-amber-300">
                  +{loyaltyConfig.pointsEarnedPerStep} punto(s)
                </strong>{' '}
                • Cada punto equivale a{' '}
                <strong className="text-emerald-300">
                  L. {loyaltyConfig.lempirasPerPointRedeem.toFixed(2)}
                </strong>{' '}
                de descuento al canjear.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCfgEnabled(loyaltyConfig.enabled);
                setCfgAmountPerPoint(String(loyaltyConfig.amountPerPoint));
                setCfgPointsPerStep(String(loyaltyConfig.pointsEarnedPerStep));
                setCfgLempirasPerPoint(String(loyaltyConfig.lempirasPerPointRedeem));
                setCfgMinRedeem(String(loyaltyConfig.minPointsToRedeem));
                setCfgWelcomeBonus(String(loyaltyConfig.welcomeBonusPoints));
                setShowLoyaltyConfigModal(true);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Settings className="w-4 h-4 text-amber-300" />
              <span>Configurar Reglas de Puntos</span>
            </button>

            <button
              type="button"
              onClick={handleSyncCustomersFromSalesHistory}
              className="px-3.5 py-2.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-600 text-white font-bold text-xs border border-indigo-400/30 flex items-center gap-1.5 cursor-pointer transition-all"
              title="Importar automáticamente clientes de ventas pasadas"
            >
              <Sparkles className="w-4 h-4 text-amber-200" />
              <span>Importar de Historial Ventas</span>
            </button>

            <button
              type="button"
              onClick={openNewLoyaltyCustomerModal}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Inscribir Cliente VIP</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>CLIENTES FRECUENTES</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-1">
              {loyaltyStats.totalCustomers}
            </p>
            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
              {loyaltyStats.redeemableCustomersCount} cliente(s) listos para canjear hoy
            </p>
          </div>

          <div className="bg-amber-50/90 p-4 rounded-2xl border border-amber-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900">
              <span>PUNTOS ACTIVOS DISPONIBLES</span>
              <Star className="w-4 h-4 text-amber-600 fill-amber-400" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-1">
              {loyaltyStats.totalActivePoints.toLocaleString()} pts
            </p>
            <p className="text-[11px] text-amber-800 font-bold mt-0.5">
              Equivalen a L. {loyaltyStats.totalActiveLempirasValue.toFixed(2)} en descuentos
            </p>
          </div>

          <div className="bg-emerald-50/90 p-4 rounded-2xl border border-emerald-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
              <span>PUNTOS YA CANJEADOS</span>
              <Gift className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-black text-emerald-950 mt-1">
              {loyaltyStats.totalRedeemedPoints.toLocaleString()} pts
            </p>
            <p className="text-[11px] text-emerald-800 font-bold mt-0.5">
              L. {loyaltyStats.totalRedeemedLempirasValue.toFixed(2)} premiados a clientes
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>COMPRAS ACUMULADAS VIP</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-1">
              L. {loyaltyStats.totalPurchasesVip.toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Mínimo para canjear: {loyaltyConfig.minPointsToRedeem} pts (L.{' '}
              {(loyaltyConfig.minPointsToRedeem * loyaltyConfig.lempirasPerPointRedeem).toFixed(2)})
            </p>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar cliente por teléfono, nombre, código VIP o RTN..."
              value={loyaltySearch}
              onChange={(e) => setLoyaltySearch(e.target.value)}
              className="w-full pl-10 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {loyaltySearch && (
              <button
                type="button"
                onClick={() => setLoyaltySearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'redeemable', label: '🎁 Listos para Canjear' },
              { id: 'diamond', label: '💎 Diamante' },
              { id: 'gold', label: '🥇 Oro' },
              { id: 'silver', label: '🥈 Plata' },
              { id: 'bronze', label: '🥉 Bronce' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLoyaltyTierFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                  loyaltyTierFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Frequent Customers Cards Grid */}
        {filteredLoyaltyCustomers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Award className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-slate-900">
              {loyaltyCustomers.length === 0
                ? 'Aún no hay Clientes Frecuentes inscritos'
                : 'No se encontraron clientes con ese filtro'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Inscribe a tus clientes con su nombre y número de teléfono o importa tus clientes del
              historial de ventas. En cada compra desde el Punto de Venta (POS) acumularán puntos
              automáticamente.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={openNewLoyaltyCustomerModal}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Inscribir Primer Cliente Frecuente</span>
              </button>
              {sales.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncCustomersFromSalesHistory}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>Importar Clientes de Ventas Realizadas</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredLoyaltyCustomers.map((cust) => {
              const tier = getCustomerVipTier(cust.totalPurchasesAmount || 0);
              const redeemValueLps =
                (Number(cust.currentPoints) || 0) * loyaltyConfig.lempirasPerPointRedeem;
              const isRedeemable =
                (Number(cust.currentPoints) || 0) >= loyaltyConfig.minPointsToRedeem;

              return (
                <div
                  key={cust.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col justify-between hover:shadow-md transition-all"
                >
                  {/* Top Digital VIP Card Header */}
                  <div
                    className={`p-4 bg-gradient-to-br ${tier.cardGradient} text-white relative overflow-hidden`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-black tracking-wider bg-white/15 px-2 py-0.5 rounded-md border border-white/20">
                            {cust.code}
                          </span>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-400 text-slate-950 px-2 py-0.5 rounded-md">
                            {tier.label}
                          </span>
                        </div>
                        <h3 className="font-black text-base text-white mt-1.5 truncate">
                          {cust.name}
                        </h3>
                        <p className="text-xs text-slate-200 flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span>{cust.phone || 'Sin teléfono'}</span>
                        </p>
                      </div>

                      <div className="text-right shrink-0 bg-black/25 backdrop-blur-xs px-3 py-2 rounded-xl border border-white/15">
                        <span className="text-[10px] uppercase tracking-wider text-amber-200 font-bold block">
                          Saldo Puntos
                        </span>
                        <span className="text-xl font-black text-amber-300 tabular-nums">
                          {cust.currentPoints}
                        </span>
                        <span className="text-[10px] text-emerald-300 font-bold block">
                          = L. {redeemValueLps.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Body Metrics */}
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold block">
                            Compras
                          </span>
                          <span className="text-xs font-black text-slate-800">
                            {cust.purchasesCount || 0}
                          </span>
                        </div>
                        <div className="border-x border-slate-200/80 px-1">
                          <span className="text-[10px] text-slate-400 font-bold block">
                            Total Comprado
                          </span>
                          <span className="text-xs font-black text-slate-800">
                            L. {(cust.totalPurchasesAmount || 0).toFixed(0)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold block">
                            Canjeados
                          </span>
                          <span className="text-xs font-black text-emerald-700">
                            {cust.totalPointsRedeemed || 0} pts
                          </span>
                        </div>
                      </div>

                      {isRedeemable ? (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                          <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                            <Gift className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Descuento disponible en caja:</span>
                          </span>
                          <span className="font-black text-emerald-700">
                            - L. {redeemValueLps.toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Faltan{' '}
                            <strong>
                              {Math.max(0, loyaltyConfig.minPointsToRedeem - cust.currentPoints)}{' '}
                              pts
                            </strong>{' '}
                            para poder canjear
                          </span>
                          <span>Mín: {loyaltyConfig.minPointsToRedeem} pts</span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons Footer */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendLoyaltyCardWhatsApp(cust)}
                        className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        title="Enviar Tarjeta Digital con saldo de puntos por WhatsApp"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Enviar Tarjeta</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCustomerForPointsAdjust(cust);
                          setAdjustMode('bonus');
                          setAdjustPointsInput('');
                          setAdjustReasonInput('');
                        }}
                        className="py-2 px-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer transition-all"
                        title="Sumar bono de puntos o canjear puntos manualmente"
                      >
                        <Gift className="w-3.5 h-3.5 text-amber-700" />
                        <span>+Pts / Canjear</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCustomerForHistoryModal(cust)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Ver historial de puntos del cliente"
                      >
                        <History className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditLoyaltyCustomerModal(cust)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Editar datos del cliente"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteLoyaltyCustomer(cust)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Eliminar cliente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MODAL 1: CONFIGURAR REGLAS DEL PROGRAMA DE PUNTOS */}
        {showLoyaltyConfigModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  <h3 className="font-black text-sm">Configurar Programa de Puntos VIP</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLoyaltyConfigModal(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveLoyaltyConfig} className="p-5 space-y-4 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div>
                    <span className="font-black text-slate-900 block">
                      Activar Programa de Puntos en Caja
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Permite acumular y canjear puntos al facturar en el POS
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={cfgEnabled}
                    onChange={(e) => setCfgEnabled(e.target.checked)}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Por cada compra de (L.):
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={cfgAmountPerPoint}
                      onChange={(e) => setCfgAmountPerPoint(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Ej. Cada L. 100 de compra
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      El cliente gana (Puntos):
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={cfgPointsPerStep}
                      onChange={(e) => setCfgPointsPerStep(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-amber-700"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Ej. Gana 1 punto
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Valor de 1 Punto al canjear (L.):
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={cfgLempirasPerPoint}
                      onChange={(e) => setCfgLempirasPerPoint(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-emerald-700"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Ej. 1 Punto = L. 5.00 de descuento
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Mínimo para canjear (Pts):
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={cfgMinRedeem}
                      onChange={(e) => setCfgMinRedeem(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Ej. A partir de 5 puntos
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Bono de Bienvenida al inscribir nuevo cliente (Pts):
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cfgWelcomeBonus}
                    onChange={(e) => setCfgWelcomeBonus(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-slate-900"
                  />
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px]">
                  <strong>Resumen de equivalencia:</strong> Si un cliente compra{' '}
                  <strong>L. {(parseFloat(cfgAmountPerPoint) || 100) * 5}</strong>, ganará{' '}
                  <strong>{(parseInt(cfgPointsPerStep, 10) || 1) * 5} puntos</strong>, equivalentes a{' '}
                  <strong>
                    L.{' '}
                    {(
                      (parseInt(cfgPointsPerStep, 10) || 1) *
                      5 *
                      (parseFloat(cfgLempirasPerPoint) || 5)
                    ).toFixed(2)}
                  </strong>{' '}
                  de descuento para su próxima compra.
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowLoyaltyConfigModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer"
                  >
                    Guardar Reglas
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: CREAR / EDITAR CLIENTE FRECUENTE */}
        {isLoyaltyCustomerModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <User className="w-5 h-5 text-amber-400" />
                  <h3 className="font-black text-sm">
                    {editingLoyaltyCustomer
                      ? `Editar Cliente (${editingLoyaltyCustomer.code})`
                      : 'Inscribir Nuevo Cliente Frecuente'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLoyaltyCustomerModalOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveLoyaltyCustomer} className="p-5 space-y-3.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nombre Completo del Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. María Fernanda López"
                    value={custFormName}
                    onChange={(e) => setCustFormName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Teléfono / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="Ej. 9876-5432"
                      value={custFormPhone}
                      onChange={(e) => setCustFormPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      RTN / Identidad (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="0801-..."
                      value={custFormRtn}
                      onChange={(e) => setCustFormRtn(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-slate-900"
                    />
                  </div>
                </div>

                {!editingLoyaltyCustomer && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Puntos Iniciales de Bienvenida
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                      value={custFormInitialPoints}
                      onChange={(e) => setCustFormInitialPoints(e.target.value)}
                      className="w-full px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl font-black text-amber-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Notas / Preferencias de Talla o Estilo (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Talla M, prefiere pago por transferencia..."
                    value={custFormNotes}
                    onChange={(e) => setCustFormNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsLoyaltyCustomerModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black cursor-pointer"
                  >
                    {editingLoyaltyCustomer ? 'Guardar Cambios' : 'Crear Tarjeta VIP'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: SUMAR BONO O CANJEAR PUNTOS MANUALMENTE */}
        {customerForPointsAdjust && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Gift className="w-5 h-5 text-amber-400" />
                  <h3 className="font-black text-sm">
                    Gestionar Puntos — {customerForPointsAdjust.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerForPointsAdjust(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAdjustCustomerPoints} className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-slate-100 flex items-center justify-between">
                  <span className="font-bold text-slate-700">Saldo Actual del Cliente:</span>
                  <span className="font-black text-base text-amber-700">
                    {customerForPointsAdjust.currentPoints} pts (L.{' '}
                    {(
                      customerForPointsAdjust.currentPoints * loyaltyConfig.lempirasPerPointRedeem
                    ).toFixed(2)}
                    )
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustMode('bonus')}
                    className={`py-2.5 px-3 rounded-xl font-black border cursor-pointer transition-all ${
                      adjustMode === 'bonus'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    + Acreditar Bono de Puntos
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustMode('redeem')}
                    className={`py-2.5 px-3 rounded-xl font-black border cursor-pointer transition-all ${
                      adjustMode === 'redeem'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    - Canjear / Descontar Puntos
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Cantidad de Puntos a {adjustMode === 'bonus' ? 'Sumar' : 'Canjear'}:
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={
                      adjustMode === 'redeem' ? customerForPointsAdjust.currentPoints : undefined
                    }
                    required
                    placeholder="Ej. 10"
                    value={adjustPointsInput}
                    onChange={(e) => setAdjustPointsInput(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-black text-base text-slate-900"
                  />
                  {adjustPointsInput && (
                    <span className="text-[11px] font-bold text-emerald-700 mt-1 block">
                      Equivalente en Lempiras: L.{' '}
                      {(
                        (parseFloat(adjustPointsInput) || 0) * loyaltyConfig.lempirasPerPointRedeem
                      ).toFixed(2)}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Motivo / Concepto:
                  </label>
                  <input
                    type="text"
                    placeholder={
                      adjustMode === 'bonus'
                        ? 'Ej. Regalía de cumpleaños / Promoción especial'
                        : 'Ej. Canje de descuento en tienda'
                    }
                    value={adjustReasonInput}
                    onChange={(e) => setAdjustReasonInput(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCustomerForPointsAdjust(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black cursor-pointer"
                  >
                    Confirmar Ajuste
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 4: HISTORIAL DE PUNTOS DEL CLIENTE */}
        {customerForHistoryModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[82vh] flex flex-col overflow-hidden">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-black text-sm">
                    Historial de Puntos — {customerForHistoryModal.name}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Código {customerForHistoryModal.code} • Saldo actual:{' '}
                    {customerForHistoryModal.currentPoints} pts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerForHistoryModal(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto flex-1 space-y-2">
                {!(customerForHistoryModal.history || []).length ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    Aún no hay movimientos de puntos registrados para este cliente.
                  </p>
                ) : (
                  (customerForHistoryModal.history || []).map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded font-black text-[10px] ${
                              log.points >= 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {log.points >= 0 ? `+${log.points} pts` : `${log.points} pts`}
                          </span>
                          <span className="font-bold text-slate-800">
                            {log.notes ||
                              (log.type === 'earn'
                                ? `Compra ${log.saleNumber || ''}`
                                : 'Canje de puntos')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {log.dateFormatted}{' '}
                          {log.registeredBy ? `• Por: ${log.registeredBy}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-slate-400 block">Saldo</span>
                        <span className="font-black text-slate-900">{log.balanceAfter} pts</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    );
  }

  // ==================== RENDER MODE 1: CASH REGISTER / ARQUEO ====================
  if (mode === 'cash-register') {
    const countedNum = parseFloat(countedCashInput) || 0;
    const liveDiff = countedCashInput.trim() !== '' ? countedNum - activeShiftMetrics.expectedCash : 0;

    return (
      <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-32">
        <div className="w-full max-w-[1640px] mx-auto space-y-5">
        {/* Top Status Banner */}
        <div
          className={`p-4 sm:p-5 rounded-2xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            activeShift
              ? 'bg-emerald-950 text-white border-emerald-700'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                activeShift
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              {activeShift ? <Unlock className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    activeShift
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {activeShift ? 'TURNO EN CURSO • CAJA ABIERTA' : 'CAJA CERRADA'}
                </span>
                {activeShift && (
                  <span className="text-xs text-emerald-200 font-mono">
                    Desde: {activeShift.openedDate} • Cajero: {activeShift.openedBy}
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-black mt-1">
                {activeShift
                  ? `Efectivo Esperado en Gaveta: L. ${activeShiftMetrics.expectedCash.toFixed(2)}`
                  : 'Apertura de Turno / Caja Diaria'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {activeShift
                  ? 'El sistema suma automáticamente tus ventas en efectivo, abonos de clientes y descuenta las salidas de caja.'
                  : 'Registra con cuánto dinero en efectivo inicia la caja hoy para llevar el control exacto del turno.'}
              </p>
            </div>
          </div>

          {activeShift ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  handlePrintShiftReport({
                    ...activeShift,
                    cashSalesTotal: activeShiftMetrics.cashSales,
                    transferSalesTotal: activeShiftMetrics.transferSales,
                    cardSalesTotal: activeShiftMetrics.cardSales,
                    creditSalesTotal: activeShiftMetrics.creditSales,
                    creditAbonosCashTotal: activeShiftMetrics.creditAbonosCash,
                    cashOutTotal: activeShiftMetrics.cashOutTotal,
                    expectedCashInDrawer: activeShiftMetrics.expectedCash,
                  })
                }
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5"
                title="Imprimir o descargar en PDF el corte parcial del turno actual"
              >
                <Printer className="w-4 h-4 text-emerald-300" />
                <span>Imprimir / PDF Corte Parcial</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleOpenShift} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  L.
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="Efectivo inicial (ej. 1500)"
                  value={openingCashInput}
                  onChange={(e) => setOpeningCashInput(e.target.value)}
                  className="w-full sm:w-52 pl-8 pr-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingShift}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-md"
              >
                <Unlock className="w-4 h-4" />
                <span>Abrir Caja Ahora</span>
              </button>
            </form>
          )}
        </div>

        {/* Live Shift Breakdown + Cash Out + Close Shift */}
        {activeShift && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Column 1: Live Cash Drawer Calculation */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>Resumen de Efectivo del Turno</span>
                </h3>
                <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-lg">
                  {activeShiftMetrics.salesCount} ventas
                </span>
              </div>

              <div className="space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600 font-medium">(+) Efectivo Inicial (Apertura):</span>
                  <span className="font-bold text-slate-900">
                    L. {activeShift.openingCash.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600 font-medium">(+) Ventas en Efectivo:</span>
                  <span className="font-bold text-emerald-700">
                    + L. {activeShiftMetrics.cashSales.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600 font-medium">(+) Abonos Crédito en Efectivo:</span>
                  <span className="font-bold text-emerald-700">
                    + L. {activeShiftMetrics.creditAbonosCash.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-600 font-medium">(−) Salidas de Efectivo / Gastos:</span>
                  <span className="font-bold text-rose-600">
                    − L. {activeShiftMetrics.cashOutTotal.toFixed(2)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                  <span className="font-extrabold text-emerald-950 text-xs uppercase">
                    (=) Efectivo Esperado en Caja:
                  </span>
                  <span className="text-base sm:text-lg font-black text-emerald-800">
                    L. {activeShiftMetrics.expectedCash.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Other payment methods during shift */}
              <div className="pt-2 space-y-1.5 text-xs text-slate-600">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Otros Medios de Pago en este Turno
                </p>
                <div className="flex justify-between">
                  <span>Transferencias Bancarias:</span>
                  <span className="font-bold text-slate-800">
                    L. {activeShiftMetrics.transferSales.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Ventas con Tarjeta (POS):</span>
                  <span className="font-bold text-slate-800">
                    L. {activeShiftMetrics.cardSales.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Ventas al Crédito (Fiado):</span>
                  <span className="font-bold text-amber-700">
                    L. {activeShiftMetrics.creditSales.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Column 2: Record Cash Out / Petty Cash Expense */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4 flex flex-col">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <ArrowDownRight className="w-4 h-4 text-rose-600" />
                  <span>Registrar Salida de Efectivo (Caja Chica)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Registra retiros de la gaveta para pagos rápidos (agua, bolsas, envío, comida, etc.)
                </p>
              </div>

              <form onSubmit={handleAddCashOutMovement} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Monto a Retirar (L.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="0.00"
                      value={cashOutAmount}
                      onChange={(e) => setCashOutAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Categoría
                    </label>
                    <select
                      value={cashOutCategory}
                      onChange={(e) => setCashOutCategory(e.target.value as ExpenseCategory)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Motivo / Descripción
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Compra de bolsas, pago de flete, agua..."
                    value={cashOutReason}
                    onChange={(e) => setCashOutReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alsoRecordInExpenses}
                    onChange={(e) => setAlsoRecordInExpenses(e.target.checked)}
                    className="rounded text-rose-600 focus:ring-rose-500"
                  />
                  <span>Sumar también al módulo de Gastos Operativos del Local</span>
                </label>

                <button
                  type="submit"
                  disabled={isSavingShift}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer transition-all flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Registrar Salida de Efectivo</span>
                </button>
              </form>

              {/* List of cash movements in current shift */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pt-2 border-t border-slate-100 max-h-40">
                {(activeShift.cashMovements || []).length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-4">
                    Sin salidas de efectivo en este turno.
                  </p>
                ) : (
                  activeShift.cashMovements.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <p className="font-bold text-slate-800 truncate">{m.reason}</p>
                        <p className="text-[10px] text-slate-400">
                          {m.dateFormatted} • {m.category}
                        </p>
                      </div>
                      <span className="font-black text-rose-600 shrink-0">
                        - L. {m.amount.toFixed(2)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Column 3: Final Count & Close Shift (Arqueo) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  <span>Arqueo y Cierre de Turno</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Cuenta los billetes y monedas físicos en gaveta y compáralos contra el saldo esperado.
                </p>
              </div>

              <form onSubmit={handleCloseShift} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Dinero Físico Contado en Caja (L.)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      L.
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder={activeShiftMetrics.expectedCash.toFixed(2)}
                      value={countedCashInput}
                      onChange={(e) => setCountedCashInput(e.target.value)}
                      className="w-full pl-8 pr-20 py-2.5 rounded-xl border border-slate-300 text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setCountedCashInput(activeShiftMetrics.expectedCash.toFixed(2))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-1 rounded-lg border border-indigo-200 cursor-pointer"
                    >
                      Cuadre Exacto
                    </button>
                  </div>
                </div>

                {countedCashInput.trim() !== '' && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                      Math.abs(liveDiff) < 0.01
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : liveDiff > 0
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <span>Diferencia de Arqueo:</span>
                    <span className="text-sm font-black">
                      {Math.abs(liveDiff) < 0.01
                        ? '✓ Cuadre Exacto (L. 0.00)'
                        : liveDiff > 0
                        ? `Sobrante: + L. ${liveDiff.toFixed(2)}`
                        : `Faltante: − L. ${Math.abs(liveDiff).toFixed(2)}`}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Observaciones del Cierre (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Se dejó fondo de L. 1,000 para mañana..."
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSavingShift}
                  className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm cursor-pointer transition-all flex items-center justify-center gap-2 shadow-md"
                >
                  <Lock className="w-4 h-4 text-emerald-400" />
                  <span>Cerrar Turno y Guardar Arqueo</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* History of Closed Shifts */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-black text-slate-900 text-sm">
              Historial de Arqueos y Cierres de Caja ({shifts.filter((s) => s.status === 'closed').length})
            </h3>
          </div>

          {shifts.filter((s) => s.status === 'closed').length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              Aún no hay cierres de caja registrados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Apertura / Cierre</th>
                    <th className="py-3 px-4">Cajero</th>
                    <th className="py-3 px-4 text-right">Inicial</th>
                    <th className="py-3 px-4 text-right">Ventas Efec.</th>
                    <th className="py-3 px-4 text-right">Salidas</th>
                    <th className="py-3 px-4 text-right">Esperado</th>
                    <th className="py-3 px-4 text-right">Contado</th>
                    <th className="py-3 px-4 text-center">Diferencia</th>
                    <th className="py-3 px-4 text-center">Reporte</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shifts
                    .filter((s) => s.status === 'closed')
                    .map((s) => {
                      const diff = Number(s.difference || 0);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-800">{s.closedDate}</div>
                            <div className="text-[10px] text-slate-400">Abrió: {s.openedDate}</div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-700">
                            {s.closedBy || s.openedBy}
                          </td>
                          <td className="py-3 px-4 text-right font-mono">
                            L. {(s.openingCash || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-emerald-700 font-bold">
                            +L. {((s.cashSalesTotal || 0) + (s.creditAbonosCashTotal || 0)).toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-rose-600">
                            -L. {(s.cashOutTotal || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                            L. {(s.expectedCashInDrawer || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                            L. {(s.countedPhysicalCash || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                Math.abs(diff) < 0.01
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : diff > 0
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {Math.abs(diff) < 0.01
                                ? 'Exacto'
                                : diff > 0
                                ? `+L. ${diff.toFixed(2)}`
                                : `-L. ${Math.abs(diff).toFixed(2)}`}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handlePrintShiftReport(s)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                title="Imprimir reporte de arqueo (Elegir Impresora)"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadShiftArqueoPdf(s, storeSettings);
                                  showToast('PDF de Arqueo de Caja descargado.', 'success');
                                }}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                title="Descargar Arqueo en PDF (.pdf)"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Multi-Printer & PDF Modal for Shift Arqueo */}
        {shiftForPrintModal && (
          <PrintFormatModal
            isOpen={Boolean(shiftForPrintModal)}
            onClose={() => setShiftForPrintModal(null)}
            title="Reporte de Arqueo y Cierre de Caja"
            subtitle={`Cajero: ${shiftForPrintModal.closedBy || shiftForPrintModal.openedBy}`}
            storeSettings={storeSettings}
            buildHtml={(fmt) => buildShiftArqueoHtml(shiftForPrintModal, storeSettings, fmt)}
            onDownloadPdf={() => downloadShiftArqueoPdf(shiftForPrintModal, storeSettings)}
            showToast={showToast}
          />
        )}
        </div>
      </div>
    );
  }

  // ==================== RENDER MODE 2: CREDIT ACCOUNTS / CARTERA & COBRADOR DE RUTA ====================
  if (mode === 'credits') {
    const isRoutePanelActive = !canViewCostsAndProfits || adminCreditsViewMode === 'route_panel';

    const aboneModalAnalytics = selectedSaleForAbone
      ? getSaleCreditAnalytics(selectedSaleForAbone)
      : null;
    const simulatedAboneAmt = Math.max(0, parseFloat(aboneAmount) || 0);
    const simulatedNewPaid = aboneModalAnalytics
      ? Math.min(aboneModalAnalytics.totalSale, aboneModalAnalytics.paid + simulatedAboneAmt)
      : 0;
    const simulatedNewBalance = aboneModalAnalytics
      ? Math.max(0, aboneModalAnalytics.totalSale - simulatedNewPaid)
      : 0;
    const simulatedCostRecovered = aboneModalAnalytics
      ? Math.min(aboneModalAnalytics.totalCost, simulatedNewPaid)
      : 0;
    const simulatedCostRemaining = aboneModalAnalytics
      ? Math.max(0, aboneModalAnalytics.totalCost - simulatedNewPaid)
      : 0;
    const simulatedIsCostRecovered = aboneModalAnalytics
      ? aboneModalAnalytics.totalCost > 0
        ? simulatedNewPaid >= aboneModalAnalytics.totalCost - 0.01
        : simulatedNewPaid > 0
      : false;
    const simulatedRealizedProfit = aboneModalAnalytics
      ? Math.max(0, simulatedNewPaid - aboneModalAnalytics.totalCost)
      : 0;

    const controlModalAnalytics = selectedSaleForControl
      ? getSaleCreditAnalytics(selectedSaleForControl)
      : null;

    const creditMapAccounts = filteredCreditSales.map((s) => {
      const an = getSaleCreditAnalytics(s);
      return {
        sale: s,
        controlMeta: an.controlMeta,
        balanceDue: an.balanceDue,
        isPaid: an.isPaid,
        alertStatus: an.alertStatus,
        effectiveNextDate: an.effectiveNextDate,
      };
    });

    return (
      <div className="flex-1 min-h-0 h-full w-full overflow-y-auto overflow-x-hidden scroll-container px-2.5 sm:px-5 md:px-6 lg:px-8 py-2.5 sm:py-5 pb-24 sm:pb-12">
        <div className="w-full max-w-[1640px] mx-auto space-y-3 sm:space-y-4 lg:space-y-5 min-w-0">
          {/* ==================== TOP HEADER: ADMIN CONTROL BAR OR EXCLUSIVE ROUTE COLLECTOR BANNER ==================== */}
          {isAdminSession ? (
            <div className="bg-slate-900 text-white p-3.5 sm:p-5 rounded-2xl border border-slate-800 shadow-md flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0 font-black text-base sm:text-lg">
                  🛵
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                      Cuentas por Cobrar y Cobradores de Ruta
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-400/30 whitespace-nowrap">
                      {activeRouteCollectors.length} cobrador(es) activo(s)
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-1 leading-relaxed">
                    Crea deudas de artículos para clientes, asigna el panel exclusivo de Cobrador de Ruta a colaboradores, programa cobros automáticos y recibe alertas en tiempo real.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex xl:flex-wrap items-stretch xl:items-center gap-2 pt-1 xl:pt-0 border-t border-slate-800/80 xl:border-t-0">
                {onRecordSale && (
                  <>
                    <button
                      type="button"
                      onClick={() => openCreateDebtModal('new')}
                      className="min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs text-center leading-tight active:scale-[0.98] transition-transform"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Crear Deuda a Cliente</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateDebtModal('historical')}
                      className="min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs border border-indigo-400/40 text-center leading-tight active:scale-[0.98] transition-transform"
                      title="Ingresar una venta al crédito de antes de usar la app con su historial de abonos previos"
                    >
                      <History className="w-4 h-4 shrink-0" />
                      <span>Ingresar Crédito con Abonos Previos</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowAdminCollectorConfigModal(true)}
                  className="min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs text-center leading-tight active:scale-[0.98] transition-transform"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>Configurar Cobradores y Reglas</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAdminAlertsModal(true)}
                  className={`min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer border transition-all text-center leading-tight active:scale-[0.98] ${
                    unreadCollectorAlertsCount > 0
                      ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400 animate-pulse'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  }`}
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>Alertas de Cobradores</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      unreadCollectorAlertsCount > 0
                        ? 'bg-white text-rose-700'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {unreadCollectorAlertsCount > 0
                      ? `${unreadCollectorAlertsCount} nueva(s)`
                      : routeCollectorAlerts.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setAdminCreditsViewMode(
                      adminCreditsViewMode === 'admin_full' ? 'route_panel' : 'admin_full'
                    )
                  }
                  className={`sm:col-span-2 xl:col-span-1 min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer border text-center leading-tight active:scale-[0.98] transition-transform ${
                    adminCreditsViewMode === 'route_panel'
                      ? 'bg-teal-500 text-slate-950 border-teal-400 font-black'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  }`}
                  title="Alternar entre la vista financiera completa del Administrador y el Panel de Cobrador de Ruta"
                >
                  <span>
                    {adminCreditsViewMode === 'route_panel'
                      ? '📊 Volver a Vista Admin'
                      : '🛵 Ver Panel Cobrador'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950 text-white p-3.5 sm:p-5 rounded-2xl border border-amber-500/30 shadow-md flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0 text-lg sm:text-xl font-black">
                  🛵
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                      Panel Exclusivo • Cobrador de Ruta
                    </span>
                    <span className="text-xs font-bold text-amber-200 truncate">
                      Colaborador: {currentUserName}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-black text-white mt-1 leading-tight">
                    Control de Clientes por Cobrar, Abonos y Alertas de Ruta
                  </h2>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                    Registra abonos en ruta, envía avisos por WhatsApp (Preventivo, Toca Hoy, Vencido y Estado de Cuenta), programa cobros, registra visitas y envía alertas al Administrador.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setCreditFilter(creditFilter === 'alerts' ? 'pending' : 'alerts')}
                  className={`w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer border active:scale-[0.98] transition-transform ${
                    creditPortfolioStats.totalAlertsCount > 0
                      ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
                      : 'bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>
                    Cobros para Hoy / Vencidos ({creditPortfolioStats.overdueCount + creditPortfolioStats.dueTodayCount})
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* ==================== UNREAD COLLECTOR ALERTS BANNER FOR ADMIN ==================== */}
          {isAdminSession && unreadCollectorAlertsCount > 0 && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 shadow-xs">
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 font-black">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs sm:text-sm font-black text-rose-950 leading-snug">
                    🔔 Tienes {unreadCollectorAlertsCount} alerta(s) nueva(s) enviada(s) por tus Cobradores de Ruta
                  </h3>
                  <p className="text-[11px] text-rose-800 mt-0.5 break-words">
                    Última alerta: <strong>{routeCollectorAlerts.find((a) => a.status === 'unread')?.title}</strong> —{' '}
                    {routeCollectorAlerts.find((a) => a.status === 'unread')?.customerName} (por{' '}
                    {routeCollectorAlerts.find((a) => a.status === 'unread')?.collectorName})
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAdminAlertsModal(true)}
                  className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer text-center"
                >
                  Ver Bandeja
                </button>
                <button
                  type="button"
                  onClick={handleMarkAllCollectorAlertsReviewed}
                  className="min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold text-xs cursor-pointer text-center"
                >
                  Marcar leídas
                </button>
              </div>
            </div>
          )}

          {/* ==================== TOP KPI CARDS (ROUTE MODE VS ADMIN FULL MODE) ==================== */}
          {isRoutePanelActive ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-amber-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-amber-700 block leading-tight">
                  Saldo por Cobrar en Ruta
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-amber-700 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalReceivable.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {creditPortfolioStats.pendingAccountsCount} cliente(s) con deuda activa
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-rose-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-rose-700 block leading-tight">
                  ¡Toca Cobrar Hoy / Vencidos!
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-rose-600 mt-1 block tabular-nums">
                  {creditPortfolioStats.overdueCount + creditPortfolioStats.dueTodayCount}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {creditPortfolioStats.overdueCount} atrasado(s) · {creditPortfolioStats.dueTodayCount} tocan hoy
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-indigo-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-indigo-700 block leading-tight">
                  Próximos Cobros Programados
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-indigo-700 mt-1 block tabular-nums">
                  {creditPortfolioStats.upcomingCount}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  En los próximos {routeCollectorConfig.upcomingAlertDays} día(s)
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-emerald-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-700 block leading-tight">
                  Total Abonos Recibidos
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalCollectedFromCredits.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  Pagos acumulados de la cartera
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-amber-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-amber-700 block leading-tight">
                  Total por Cobrar (Cartera)
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-amber-700 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalReceivable.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {creditPortfolioStats.pendingAccountsCount} cuenta(s) activa(s)
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-slate-600 block leading-tight">
                  Costo por Recuperar
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalCostRemainingInStreet.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {creditPortfolioStats.accountsRecoveringCostCount} cuenta(s) cubriendo costo
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-emerald-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-700 block leading-tight">
                  Ganancia por Cobrar (Calle)
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-emerald-700 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalProfitRemainingInStreet.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-emerald-700 font-semibold mt-0.5 leading-snug">
                  {creditPortfolioStats.accountsInProfitZoneCount} cuenta(s) 100% en Ganancia
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-teal-200 shadow-xs min-w-0 flex flex-col justify-between">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase text-teal-700 block leading-tight">
                  Ganancia Ya Cobrada (Mano)
                </span>
                <span className="text-base sm:text-xl lg:text-2xl font-black text-teal-700 mt-1 block tabular-nums break-words">
                  L. {creditPortfolioStats.totalRealizedProfitInHand.toFixed(2)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 tabular-nums mt-0.5 leading-snug">
                  Total abonado: L. {creditPortfolioStats.totalCollectedFromCredits.toFixed(2)}
                </span>
              </div>

              <div className="bg-white p-3 sm:p-4 rounded-2xl border border-rose-200 shadow-xs col-span-2 lg:col-span-1 min-w-0 flex flex-row lg:flex-col items-center lg:items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] sm:text-[11px] font-bold uppercase text-rose-700 block leading-tight">
                    Alertas de Cobro de Abono
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 block leading-snug lg:hidden">
                    {creditPortfolioStats.overdueCount} vencido(s) · {creditPortfolioStats.dueTodayCount} hoy ·{' '}
                    {creditPortfolioStats.upcomingCount} próx.
                  </span>
                </div>
                <span className="text-xl sm:text-2xl font-black text-rose-600 lg:mt-1 block tabular-nums shrink-0">
                  {creditPortfolioStats.totalAlertsCount}
                </span>
                <span className="hidden lg:block text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {creditPortfolioStats.overdueCount} vencido(s) · {creditPortfolioStats.dueTodayCount} hoy ·{' '}
                  {creditPortfolioStats.upcomingCount} próx.
                </span>
              </div>
            </div>
          )}

          {/* ==================== CENTRO DE ALERTAS DE RUTA Y AVISOS DE COBRO ==================== */}
          {creditPortfolioStats.alertSales.length > 0 && (
            <div className="bg-white rounded-2xl border border-rose-200 p-3 sm:p-4 shadow-xs space-y-2.5 sm:space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-start sm:items-center gap-2 min-w-0">
                  <Bell className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                      Alertas de Ruta: Clientes que Toca Cobrar ({creditPortfolioStats.alertSales.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Clientes con fecha de abono vencida, que corresponden cobrar hoy o en los próximos{' '}
                      {routeCollectorConfig.upcomingAlertDays} días
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setOpenAlertsBanner(!openAlertsBanner)}
                    className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-900 font-bold text-xs cursor-pointer whitespace-nowrap text-center"
                  >
                    {openAlertsBanner ? 'Ocultar ▲' : 'Mostrar ▼'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditFilter(creditFilter === 'alerts' ? 'pending' : 'alerts')}
                    className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs cursor-pointer whitespace-nowrap text-center"
                  >
                    {creditFilter === 'alerts' ? 'Ver pendientes' : 'Filtrar alertas'}
                  </button>
                </div>
              </div>

              {openAlertsBanner && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {creditPortfolioStats.alertSales.slice(0, 6).map(({ sale, analytics }) => {
                  const isOverdue = analytics.alertStatus === 'overdue';
                  const isDueToday = analytics.alertStatus === 'due_today';
                  const templateToUse: CreditCollectionNoticeLog['type'] = isOverdue
                    ? 'overdue'
                    : isDueToday
                    ? 'due_today'
                    : 'preventive';

                  return (
                    <div
                      key={`alert_${sale.id}`}
                      className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 min-w-0 ${
                        isOverdue
                          ? 'bg-rose-50/60 border-rose-200'
                          : isDueToday
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                            <span
                              className={
                                isOverdue
                                  ? 'text-rose-700'
                                  : isDueToday
                                  ? 'text-amber-800'
                                  : 'text-slate-700'
                              }
                            >
                              {isOverdue
                                ? `🚨 Atrasado (${Math.abs(analytics.daysDiff || 0)}d)`
                                : isDueToday
                                ? '🔔 ¡Toca Cobrar Hoy!'
                                : `📅 Próximo en ${analytics.daysDiff}d`}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-600">{sale.saleNumber}</span>
                          </div>
                          <p className="text-xs font-black text-slate-900 mt-0.5 truncate">
                            {sale.customerName || 'Cliente'}
                          </p>
                          <p className="text-[11px] text-slate-600 tabular-nums leading-snug">
                            Cobro: <strong>{analytics.effectiveNextDate}</strong>
                            {analytics.controlMeta?.installmentAmount
                              ? ` · Cuota: L. ${analytics.controlMeta.installmentAmount.toFixed(2)}`
                              : ''}
                          </p>
                          {analytics.controlMeta?.customerAddressOrRoute && (
                            <p className="text-[10px] text-slate-500 truncate mt-0.5">
                              📍 {analytics.controlMeta.customerAddressOrRoute}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs sm:text-sm font-black text-slate-900 block tabular-nums">
                            L. {analytics.balanceDue.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-slate-500 block tabular-nums">
                            Abonado: L. {analytics.paid.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/60">
                        <button
                          type="button"
                          onClick={() => openAboneModalForSale(sale)}
                          className="sm:flex-1 min-h-[38px] sm:min-h-0 py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          💵 Abonar
                        </button>
                        {onUpdateSale && (
                          <button
                            type="button"
                            onClick={() => openSettleCreditModal(sale)}
                            className="min-h-[38px] sm:min-h-0 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                            title="Finiquitar crédito (pago en 3 meses con descuento del saldo restante)"
                          >
                            🏁 Finiquitar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSaleForQuickSchedule(sale);
                            setQuickScheduleFrequency(
                              analytics.controlMeta?.paymentFrequency ||
                                routeCollectorConfig.defaultPaymentFrequency ||
                                'weekly'
                            );
                            setQuickScheduleDate(
                              calculateNextDateByFrequency(
                                analytics.controlMeta?.paymentFrequency,
                                analytics.effectiveNextDate
                              )
                            );
                            setQuickScheduleNote('');
                          }}
                          className="min-h-[38px] sm:min-h-0 py-1.5 px-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-[11px] flex items-center justify-center cursor-pointer whitespace-nowrap"
                          title="Programar o cambiar fecha del siguiente cobro"
                        >
                          📅 Próx.
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSaleForCollectorAlert(sale);
                            setCollectorAlertType('customer_absent');
                            setCollectorAlertMessage('');
                            setCollectorAlertNextDate('');
                          }}
                          className="min-h-[38px] sm:min-h-0 py-1.5 px-2 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold text-[11px] flex items-center justify-center cursor-pointer"
                          title="Enviar alerta de cobro al Administrador"
                        >
                          📣 Alerta
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendCreditReminderWhatsApp(sale, templateToUse)}
                          className="min-h-[38px] sm:min-h-0 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                          title="Enviar aviso rápido por WhatsApp al cliente"
                        >
                          <WhatsAppIcon className="w-3.5 h-3.5 fill-white shrink-0" />
                          <span className="sm:hidden">WhatsApp</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openControlModalForSale(sale)}
                          className="min-h-[38px] sm:min-h-0 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                          title="Abrir los 4 avisos por WhatsApp, bitácora de visitas y programación"
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>Avisos</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {/* ==================== SEARCH, COLLECTOR FILTER & STATUS FILTER BAR ==================== */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 w-full xl:max-w-md min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Buscar cliente por nombre, teléfono, ruta o factura..."
                  value={creditSearch}
                  onChange={(e) => setCreditSearch(e.target.value)}
                  className="w-full min-h-[42px] sm:min-h-0 pl-10 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                {creditSearch && (
                  <button
                    type="button"
                    onClick={() => setCreditSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isAdminSession && collaboratorUsers.length > 0 && (
                <select
                  value={selectedCollectorFilter}
                  onChange={(e) => setSelectedCollectorFilter(e.target.value)}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 bg-amber-50/70 border border-amber-200 rounded-xl text-xs font-bold text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="all">🛵 Todos los Cobradores ({creditSales.length})</option>
                  {collaboratorUsers.map((col) => (
                    <option key={col.id} value={col.username}>
                      🛵 Ruta de: {col.name} (@{col.username})
                    </option>
                  ))}
                  <option value="__unassigned__">Sin cobrador asignado</option>
                </select>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
              <div className="flex items-center sm:flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => setCreditFilter('pending')}
                  className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                    creditFilter === 'pending'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pendientes ({creditPortfolioStats.pendingAccountsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setCreditFilter('alerts')}
                  className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                    creditFilter === 'alerts'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Alertas Cobro ({creditPortfolioStats.totalAlertsCount})
                </button>
                {!isRoutePanelActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCreditFilter('profit_zone')}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                        creditFilter === 'profit_zone'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      En Ganancia ({creditPortfolioStats.accountsInProfitZoneCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreditFilter('recovering_cost')}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                        creditFilter === 'recovering_cost'
                          ? 'bg-slate-800 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Cubriendo Costo ({creditPortfolioStats.accountsRecoveringCostCount})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setCreditFilter('paid')}
                  className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                    creditFilter === 'paid'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Canceladas ({creditPortfolioStats.paidAccountsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setCreditFilter('all')}
                  className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                    creditFilter === 'all'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todas ({creditSales.length})
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAllCustomersMapModal(true)}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                  title="Ver en un solo mapa la ubicación de todos los clientes de Cuentas por Cobrar"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-100 shrink-0" />
                  <span>
                    Mapa de Clientes (
                    {
                      filteredCreditSales.filter((s) => {
                        const m = creditAccountControls[s.id];
                        return (
                          typeof m?.customerGpsLat === 'number' &&
                          typeof m?.customerGpsLng === 'number'
                        );
                      }).length
                    }
                    )
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (filteredCreditSales.length === 0) {
                      showToast('No hay cuentas por cobrar en esta vista para imprimir.', 'warning');
                      return;
                    }
                    setShowCreditPortfolioPrintModal(true);
                  }}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                  title="Imprimir o descargar en PDF la Cartera de Cuentas por Cobrar"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Imprimir / PDF Ruta</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Search Feedback & Cross-Filter Fallback Banner */}
          {creditSearch.trim() && filteredCreditSales.length > 0 && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                isShowingGlobalSearchFallback
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <span className="font-semibold">
                {isShowingGlobalSearchFallback ? (
                  <>
                    Mostrando <strong>{filteredCreditSales.length}</strong> cuenta(s) encontradas para{' '}
                    <strong>“{creditSearch.trim()}”</strong> en todas las cuentas (incluyendo pagadas u otros filtros).
                  </>
                ) : (
                  <>
                    Se encontraron <strong>{filteredCreditSales.length}</strong> cuenta(s) para{' '}
                    <strong>“{creditSearch.trim()}”</strong>.
                  </>
                )}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {extraHiddenSearchMatchesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreditFilter('all');
                      setSelectedCollectorFilter('all');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Ver también {extraHiddenSearchMatchesCount} en Todas / Pagadas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCreditSearch('')}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer"
                >
                  Limpiar búsqueda
                </button>
              </div>
            </div>
          )}

          {/* ==================== SECCIÓN VISIBLE: CRÉDITOS CANCELADOS (LISTOS PARA FACTURA DE CANCELADO) ==================== */}
          {creditPortfolioStats.paidAccountsCount > 0 && creditFilter !== 'paid' && (
            <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Clientes Cancelados · Listos para Factura de Cancelado
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {creditPortfolioStats.paidAccountsCount} cuenta(s) liquidada(s) al 100% · Emite la factura con sello CANCELADO en cualquier momento
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCreditFilter('paid')}
                    className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    Ver todas ({creditPortfolioStats.paidAccountsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCancelledSectionExpanded((prev) => !prev)}
                    className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    {showCancelledSectionExpanded ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>

              {showCancelledSectionExpanded && (
                <div className="divide-y divide-slate-100">
                  {creditPortfolioStats.cancelledSales.slice(0, 4).map(({ sale, analytics }) => {
                    const cancelledDate = getCreditCancellationDateLabel(sale);
                    return (
                      <div
                        key={`cancelled_banner_${sale.id}`}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {sale.customerName || 'Cliente'}
                            </span>
                            <span className="text-xs font-semibold text-emerald-700">
                              Cancelado
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5 tabular-nums">
                            <span className="font-mono text-slate-600">{sale.saleNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>Liquidado: {cancelledDate}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Pagado: <strong className="text-slate-800">L. {analytics.paid.toFixed(2)}</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-semibold">Saldo L. 0.00</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setCancelledInvoiceSaleForModal(sale)}
                            className="flex-1 sm:flex-none min-h-[40px] sm:min-h-[36px] px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                            title="Abrir vista previa, imprimir o descargar PDF de la Factura de Cancelado"
                          >
                            <Receipt className="w-3.5 h-3.5 shrink-0" />
                            <span>Factura de Cancelado</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendCancelledInvoiceWhatsApp(sale)}
                            className="min-h-[40px] sm:min-h-[36px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-emerald-700 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                            title="Enviar Factura de Cancelado por WhatsApp al cliente"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-600 shrink-0" />
                            <span>WhatsApp</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== EMBEDDED MAP: UBICACIÓN DE CLIENTES CON CRÉDITO ==================== */}
          {!showAllCustomersMapModal && (
            <CreditCustomersMapPanel
              accounts={creditMapAccounts}
              variant="inline"
              defaultExpanded={true}
              onExpandFullScreen={() => setShowAllCustomersMapModal(true)}
              onEditCustomerPin={(sale) => setSelectedSaleForGpsModal(sale)}
              onRegisterAbone={(sale) => openAboneModalForSale(sale)}
              onOpenAccountControl={(sale) => openControlModalForSale(sale)}
            />
          )}

          {/* ==================== CREDIT ACCOUNTS / ROUTE CARDS LIST ==================== */}
          {filteredCreditSales.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center text-slate-400">
              <Users className="w-11 h-11 sm:w-12 sm:h-12 mx-auto mb-2 text-slate-300 stroke-1" />
              <p className="font-bold text-slate-700 text-sm sm:text-base">
                {creditSearch.trim()
                  ? `No se encontraron cuentas para “${creditSearch.trim()}”`
                  : 'No hay cuentas por cobrar en esta vista'}
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
                {creditSearch.trim() ? (
                  <>
                    Verifica el nombre, teléfono o número de factura buscado, o limpia la búsqueda para ver todas las cuentas.
                  </>
                ) : (
                  <>
                    Para registrar una deuda nueva o ingresar una venta al crédito anterior con historial de abonos previos, presiona{' '}
                    <strong>"Crear Deuda a Cliente"</strong> o{' '}
                    <strong>"Ingresar Crédito con Abonos Previos"</strong> arriba.
                  </>
                )}
              </p>
              {creditSearch.trim() ? (
                <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setCreditSearch('');
                      setCreditFilter('all');
                      setSelectedCollectorFilter('all');
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>Limpiar búsqueda y ver todas</span>
                  </button>
                </div>
              ) : (
                isAdminSession &&
                onRecordSale && (
                  <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => openCreateDebtModal('historical')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <History className="w-4 h-4 shrink-0" />
                      <span>Ingresar Crédito con Abonos Previos</span>
                    </button>
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              {filteredCreditSales.map((sale) => {
                const analytics = getSaleCreditAnalytics(sale);
                const {
                  totalSale,
                  totalCost,
                  expectedTotalProfit,
                  paid,
                  balanceDue: bal,
                  isPaid,
                  costRecovered,
                  costRemainingToRecover,
                  isCostRecovered,
                  realizedProfitCollected,
                  remainingProfitToCollect,
                  effectiveNextDate,
                  daysDiff,
                  alertStatus,
                  controlMeta,
                  noticeCount,
                  isPricingPending,
                } = analytics;
                const abonos = sale.creditPayments || [];

                // Progress bar proportions relative to totalSale
                const costShareOfSalePct =
                  totalSale > 0 ? Math.min(100, (totalCost / totalSale) * 100) : 0;
                const paidCostBarPct =
                  totalSale > 0
                    ? Math.min(costShareOfSalePct, (costRecovered / totalSale) * 100)
                    : 0;
                const paidProfitBarPct =
                  totalSale > 0
                    ? Math.min(
                        Math.max(0, 100 - costShareOfSalePct),
                        (realizedProfitCollected / totalSale) * 100
                      )
                    : 0;
                const simplePaidPct =
                  totalSale > 0 ? Math.min(100, (paid / totalSale) * 100) : 0;

                const freqLabel =
                  controlMeta?.paymentFrequency === 'weekly'
                    ? 'Semanal (7d)'
                    : controlMeta?.paymentFrequency === 'biweekly'
                    ? 'Quincenal (15d)'
                    : controlMeta?.paymentFrequency === 'monthly'
                    ? 'Mensual (30d)'
                    : controlMeta?.paymentFrequency === 'daily'
                    ? 'Diario (1d)'
                    : 'Personalizado';

                return (
                  <div
                    key={sale.id}
                    className={`bg-white rounded-2xl border p-3.5 sm:p-5 shadow-xs flex flex-col justify-between space-y-3 sm:space-y-4 min-w-0 ${
                      isPaid
                        ? 'border-emerald-200'
                        : alertStatus === 'overdue'
                        ? 'border-rose-300 ring-1 ring-rose-200'
                        : alertStatus === 'due_today'
                        ? 'border-amber-400 ring-1 ring-amber-200'
                        : isCostRecovered && !isRoutePanelActive
                        ? 'border-emerald-300'
                        : 'border-amber-200/90'
                    }`}
                  >
                    <div className="space-y-3 min-w-0">
                      {/* Header: Identity + Responsive Balance Summary */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-mono font-bold text-slate-800">
                              {sale.saleNumber}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            {isRoutePanelActive ? (
                              <span
                                className={`text-[10px] sm:text-[11px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  isPaid
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : alertStatus === 'overdue'
                                    ? 'bg-rose-100 text-rose-800'
                                    : alertStatus === 'due_today'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {isPaid
                                  ? sale.creditSettlement?.paidWithin3Months
                                    ? '✓ Finiquitado (3 meses)'
                                    : sale.creditSettlement
                                    ? '✓ Finiquitado'
                                    : '✓ Liquidado'
                                  : alertStatus === 'overdue'
                                  ? `🚨 Vencido (${Math.abs(daysDiff || 0)}d)`
                                  : alertStatus === 'due_today'
                                  ? '🔔 ¡Cobrar Hoy!'
                                  : 'Cuenta Activa'}
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] sm:text-[11px] font-black uppercase ${
                                  isPaid
                                    ? 'text-emerald-700'
                                    : isCostRecovered
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {isPaid
                                  ? sale.creditSettlement?.paidWithin3Months
                                    ? 'Finiquitado · Pago en 3 Meses'
                                    : sale.creditSettlement
                                    ? 'Crédito Finiquitado'
                                    : 'Liquidado'
                                  : isCostRecovered
                                  ? 'Costo Cubierto · En Ganancia'
                                  : 'Recuperando Costo'}
                              </span>
                            )}
                            {sale.isHistoricalPreApp && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-bold">
                                📜 Cuenta Histórica
                              </span>
                            )}
                            {isPricingPending && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black">
                                ⏳ Falta Precio Costo / Crédito
                              </span>
                            )}
                            {controlMeta?.assignedCollectorName && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
                                🛵 {controlMeta.assignedCollectorName}
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm sm:text-base font-black text-slate-900 mt-1.5 flex items-center gap-1.5 min-w-0">
                            <User className="w-4 h-4 text-amber-600 shrink-0" />
                            <span className="break-words">{sale.customerName || 'Cliente'}</span>
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                            {sale.customerPhone && (
                              <>
                                <span className="flex items-center gap-1 font-semibold text-emerald-700 tabular-nums">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  {sale.customerPhone}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>Fecha: {sale.date}</span>
                          </div>
                          {sale.creditSettlement && (
                            <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-black flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                {sale.creditSettlement.paidWithin3Months
                                  ? 'Finiquitado por pago en 3 meses'
                                  : 'Crédito finiquitado'}
                              </span>
                              {sale.creditSettlement.discountAmount > 0 && (
                                <span className="font-bold text-emerald-700 tabular-nums">
                                  · Desc. aplicado: L.{' '}
                                  {sale.creditSettlement.discountAmount.toFixed(2)} (de L.{' '}
                                  {sale.creditSettlement.originalCreditTotal.toFixed(2)})
                                </span>
                              )}
                              <span className="text-emerald-700/80">
                                · {sale.creditSettlement.settledDate} ({sale.creditSettlement.settledBy})
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 sm:block sm:p-0 sm:bg-transparent sm:border-0 sm:text-right shrink-0">
                          <div className="sm:hidden min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-500 block leading-tight">
                              Saldo Pendiente
                            </span>
                            <span className="text-[11px] text-slate-500 block tabular-nums mt-0.5">
                              Total: {isPricingPending && totalSale <= 0 ? 'Por definir' : `L. ${totalSale.toFixed(2)}`} · Abonado: L. {paid.toFixed(2)}
                            </span>
                          </div>
                          <span className="hidden sm:block text-[10px] uppercase font-bold text-slate-400">
                            Saldo Pendiente
                          </span>
                          <span
                            className={`text-lg sm:text-xl font-black block tabular-nums shrink-0 ${
                              isPricingPending && totalSale <= 0
                                ? 'text-amber-600'
                                : isPaid
                                ? 'text-emerald-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {isPricingPending && totalSale <= 0 ? 'Por definir' : `L. ${bal.toFixed(2)}`}
                          </span>
                          <span className="hidden sm:block text-[11px] text-slate-500 tabular-nums">
                            Total: {isPricingPending && totalSale <= 0 ? 'Por definir' : `L. ${totalSale.toFixed(2)}`} · Abonado: L. {paid.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* Full-width Customer Address / GPS Location Strip */}
                      <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-xs text-slate-800 min-w-0 flex-1">
                          <span className="font-bold text-amber-950 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                            <span className="break-words leading-snug">
                              {controlMeta?.customerAddressOrRoute ||
                                controlMeta?.customerGpsFormattedAddress ||
                                (typeof controlMeta?.customerGpsLat === 'number' &&
                                typeof controlMeta?.customerGpsLng === 'number'
                                  ? `Coordenadas GPS: ${controlMeta.customerGpsLat.toFixed(5)}, ${controlMeta.customerGpsLng.toFixed(5)}`
                                  : 'Sin ubicación GPS ni dirección exacta asignada')}
                            </span>
                          </span>
                          {typeof controlMeta?.customerGpsLat === 'number' &&
                            typeof controlMeta?.customerGpsLng === 'number' && (
                              <span className="text-[10px] font-semibold text-emerald-800 block mt-0.5 tabular-nums">
                                🛰️ GPS Exacto: {controlMeta.customerGpsLat.toFixed(5)},{' '}
                                {controlMeta.customerGpsLng.toFixed(5)}
                                {controlMeta.customerGpsAccuracy
                                  ? ` (±${controlMeta.customerGpsAccuracy}m)`
                                  : ''}
                                {controlMeta.customerGpsCapturedBy
                                  ? ` · Por: ${controlMeta.customerGpsCapturedBy}`
                                  : ''}
                              </span>
                            )}
                        </div>

                        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                          {typeof controlMeta?.customerGpsLat === 'number' &&
                            typeof controlMeta?.customerGpsLng === 'number' && (
                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${controlMeta.customerGpsLat},${controlMeta.customerGpsLng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] flex items-center justify-center gap-1 shadow-2xs"
                                title="Abrir navegación GPS en Google Maps hacia el cliente"
                              >
                                <Navigation className="w-3 h-3 shrink-0" />
                                <span>Ir con GPS</span>
                              </a>
                            )}
                          <button
                            type="button"
                            onClick={() => setSelectedSaleForGpsModal(sale)}
                            className="min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-[10px] flex items-center justify-center gap-1 cursor-pointer col-span-2 sm:col-span-1"
                          >
                            <MapPin className="w-3 h-3 text-emerald-700 shrink-0" />
                            <span>
                              {typeof controlMeta?.customerGpsLat === 'number'
                                ? 'Ver / Mover Pin'
                                : '📍 Marcar en Mapa'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* ==================== COLLAPSIBLE PANEL TABS (SIMPLIFIED CARD VIEW) ==================== */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            const cur = openCreditCardsAccordion[sale.id] || {};
                            setOpenCreditCardsAccordion({
                              ...openCreditCardsAccordion,
                              [sale.id]: { ...cur, costProfit: !cur.costProfit },
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                            openCreditCardsAccordion[sale.id]?.costProfit
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <TrendingUp className="w-3 h-3" />
                          <span>
                            {isRoutePanelActive ? 'Progreso' : 'Costo vs Ganancia'}
                            {openCreditCardsAccordion[sale.id]?.costProfit ? ' ▲' : ' ▼'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const cur = openCreditCardsAccordion[sale.id] || {};
                            setOpenCreditCardsAccordion({
                              ...openCreditCardsAccordion,
                              [sale.id]: { ...cur, scheduleNotices: !cur.scheduleNotices },
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                            openCreditCardsAccordion[sale.id]?.scheduleNotices
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <Bell className="w-3 h-3" />
                          <span>
                            Cobros y WhatsApp
                            {openCreditCardsAccordion[sale.id]?.scheduleNotices ? ' ▲' : ' ▼'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const cur = openCreditCardsAccordion[sale.id] || {};
                            setOpenCreditCardsAccordion({
                              ...openCreditCardsAccordion,
                              [sale.id]: { ...cur, itemsList: !cur.itemsList },
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                            openCreditCardsAccordion[sale.id]?.itemsList
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <Receipt className="w-3 h-3" />
                          <span>
                            Artículos ({(sale.items || []).length})
                            {openCreditCardsAccordion[sale.id]?.itemsList ? ' ▲' : ' ▼'}
                          </span>
                        </button>

                        {abonos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const cur = openCreditCardsAccordion[sale.id] || {};
                              setOpenCreditCardsAccordion({
                                ...openCreditCardsAccordion,
                                [sale.id]: { ...cur, abonosList: !cur.abonosList },
                              });
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                              openCreditCardsAccordion[sale.id]?.abonosList
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            <DollarSign className="w-3 h-3" />
                            <span>
                              Abonos ({abonos.length})
                              {openCreditCardsAccordion[sale.id]?.abonosList ? ' ▲' : ' ▼'}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* ==================== COLLAPSIBLE PANEL 1: COST VS PROFIT / PROGRESS ==================== */}
                      {openCreditCardsAccordion[sale.id]?.costProfit && (
                        isRoutePanelActive ? (
                          <div className="p-2.5 sm:p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-2">
                            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center bg-white rounded-lg p-2 border border-amber-200/60 text-[10px] sm:text-[11px]">
                              <div className="min-w-0">
                                <span className="text-slate-500 block leading-tight">Total Deuda</span>
                                <span className="font-black text-slate-900 tabular-nums break-words">
                                  L. {totalSale.toFixed(2)}
                                </span>
                              </div>
                              <div className="border-x border-slate-100 px-1 min-w-0">
                                <span className="text-emerald-700 font-semibold block leading-tight">
                                  Total Abonado
                                </span>
                                <span className="font-black text-emerald-700 tabular-nums break-words">
                                  L. {paid.toFixed(2)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="text-amber-800 font-semibold block leading-tight">
                                  Saldo a Cobrar
                                </span>
                                <span className="font-black text-amber-800 tabular-nums break-words">
                                  L. {bal.toFixed(2)}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-slate-600 tabular-nums">
                                <span>Avance de pago ({simplePaidPct.toFixed(0)}%)</span>
                                {controlMeta?.installmentAmount && controlMeta.installmentAmount > 0 ? (
                                  <span className="text-amber-900 font-black">
                                    Cuota acordada: L. {controlMeta.installmentAmount.toFixed(2)}
                                  </span>
                                ) : null}
                              </div>
                              <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${simplePaidPct}%` }}
                                  className="h-full bg-emerald-600 transition-all duration-200"
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`p-2.5 sm:p-3 rounded-xl border space-y-2 sm:space-y-2.5 ${
                              isCostRecovered
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <TrendingUp
                                  className={`w-4 h-4 shrink-0 ${
                                    isCostRecovered ? 'text-emerald-700' : 'text-slate-700'
                                  }`}
                                />
                                <span className="text-xs font-black text-slate-900 leading-tight">
                                  Control de Costo vs. Ganancia
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => openControlModalForSale(sale)}
                                className={`text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  isPricingPending
                                    ? 'px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-2xs'
                                    : 'text-slate-700 hover:text-slate-900 underline'
                                }`}
                                title="Editar Artículo, Precio Costo, Precio de Venta al Crédito, Cobrador y Fecha"
                              >
                                <Pencil className="w-3 h-3 shrink-0" />
                                <span>
                                  {isPricingPending
                                    ? 'Agregar Costo / Precio Crédito'
                                    : 'Editar Artículo / Precios'}
                                </span>
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center bg-white/90 rounded-lg p-2 border border-slate-200/80 text-[10px] sm:text-[11px]">
                              <div className="min-w-0">
                                <span className="text-slate-500 block leading-tight">Precio Venta</span>
                                <span
                                  className={`font-black tabular-nums break-words ${
                                    isPricingPending && totalSale <= 0
                                      ? 'text-amber-700'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {isPricingPending && totalSale <= 0
                                    ? 'Por definir'
                                    : `L. ${totalSale.toFixed(2)}`}
                                </span>
                              </div>
                              <div className="border-x border-slate-100 px-1 min-w-0">
                                <span className="text-slate-500 block leading-tight">Precio Costo</span>
                                <span
                                  className={`font-black tabular-nums break-words ${
                                    isPricingPending && totalCost <= 0
                                      ? 'text-amber-700'
                                      : 'text-slate-800'
                                  }`}
                                >
                                  {isPricingPending && totalCost <= 0
                                    ? 'Por definir'
                                    : `L. ${totalCost.toFixed(2)}`}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="text-emerald-700 font-semibold block leading-tight">
                                  Ganancia Total
                                </span>
                                <span className="font-black text-emerald-700 tabular-nums break-words">
                                  {isPricingPending && totalSale <= 0
                                    ? 'Por definir'
                                    : `L. ${expectedTotalProfit.toFixed(2)}`}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                                <span>
                                  Costo cubierto: L. {costRecovered.toFixed(2)} / L.{' '}
                                  {totalCost.toFixed(2)}
                                </span>
                                <span className="text-emerald-700">
                                  Ganancia cobrada: L. {realizedProfitCollected.toFixed(2)} / L.{' '}
                                  {expectedTotalProfit.toFixed(2)}
                                </span>
                              </div>
                              <div className="relative h-2.5 w-full bg-slate-200 rounded-full overflow-hidden flex">
                                <div
                                  style={{ width: `${paidCostBarPct}%` }}
                                  className="h-full bg-amber-500 transition-all duration-200"
                                />
                                <div
                                  style={{ width: `${paidProfitBarPct}%` }}
                                  className="h-full bg-emerald-600 transition-all duration-200"
                                />
                                {costShareOfSalePct > 0 && costShareOfSalePct < 100 && (
                                  <div
                                    style={{ left: `${costShareOfSalePct}%` }}
                                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                                  />
                                )}
                              </div>
                            </div>

                            {isPaid ? (
                              <div className="p-2 rounded-lg bg-emerald-100/80 border border-emerald-200 text-emerald-950 text-xs flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-bold leading-snug">
                                  Cuenta 100% Liquidada — Costo (L. {totalCost.toFixed(2)}) y Ganancia
                                  Total cobrados:
                                </span>
                                <span className="font-black text-emerald-800 tabular-nums shrink-0">
                                  + L. {expectedTotalProfit.toFixed(2)}
                                </span>
                              </div>
                            ) : isCostRecovered ? (
                              <div className="p-2.5 rounded-lg bg-emerald-600 text-white text-xs space-y-1 shadow-2xs">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-black uppercase tracking-tight leading-snug">
                                    ✓ ¡Precio Costo (L. {totalCost.toFixed(2)}) 100% Recuperado!
                                  </span>
                                  <span className="font-mono font-black text-emerald-100 tabular-nums shrink-0 text-[11px]">
                                    Ganancia Pura
                                  </span>
                                </div>
                                <p className="text-[11px] text-emerald-50 leading-snug">
                                  El cliente ya abonó <strong>L. {paid.toFixed(2)}</strong>. Todo lo
                                  que queda de abonar (
                                  <strong className="underline">
                                    L. {remainingProfitToCollect.toFixed(2)}
                                  </strong>
                                  ) es <strong>100% GANANCIA</strong>.
                                </p>
                              </div>
                            ) : (
                              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-950 text-[11px] leading-snug">
                                <span className="font-bold">Etapa 1 (Recuperando Precio Costo):</span>{' '}
                                Faltan{' '}
                                <strong className="font-black tabular-nums">
                                  L. {costRemainingToRecover.toFixed(2)}
                                </strong>{' '}
                                de abono para cubrir el Costo (L. {totalCost.toFixed(2)}).
                              </div>
                            )}
                          </div>
                        )
                      )}

                      {/* ==================== COLLAPSIBLE PANEL 2: SCHEDULE & WHATSAPP NOTICES ==================== */}
                      {openCreditCardsAccordion[sale.id]?.scheduleNotices && (
                        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Bell
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  alertStatus === 'overdue'
                                    ? 'text-rose-600'
                                    : alertStatus === 'due_today'
                                    ? 'text-amber-600'
                                    : 'text-slate-600'
                                }`}
                              />
                              <span className="font-black text-slate-900">
                                Programación de Cobro y Alertas
                              </span>
                            </div>

                            {!isPaid && (
                              <span
                                className={`text-[11px] font-bold ${
                                  alertStatus === 'overdue'
                                    ? 'text-rose-600'
                                    : alertStatus === 'due_today'
                                    ? 'text-amber-700'
                                    : alertStatus === 'upcoming'
                                    ? 'text-amber-600'
                                    : 'text-slate-600'
                                }`}
                              >
                                {alertStatus === 'overdue'
                                  ? `🚨 Cobro Atrasado (${Math.abs(daysDiff || 0)} día(s))`
                                  : alertStatus === 'due_today'
                                  ? '🔔 ¡Hoy Toca Cobrar Abono!'
                                  : alertStatus === 'upcoming'
                                  ? `📅 Próximo abono en ${daysDiff} día(s)`
                                  : effectiveNextDate
                                  ? `Programado: ${effectiveNextDate}`
                                  : 'Sin fecha de próximo abono'}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] text-slate-600 bg-white sm:bg-transparent p-2 sm:p-0 rounded-lg sm:rounded-none border border-slate-200/70 sm:border-0">
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-400 sm:hidden block">Siguiente Cobro</span>
                              <span className="hidden sm:inline">Siguiente Cobro: </span>
                              <strong className="text-slate-900 tabular-nums">
                                {effectiveNextDate || 'No asignado'}
                              </strong>
                            </div>

                            <span aria-hidden="true" className="hidden sm:inline text-slate-300">
                              ·
                            </span>

                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-400 sm:hidden block">Frecuencia</span>
                              <span className="hidden sm:inline">Frecuencia: </span>
                              <span className="font-semibold sm:font-normal text-slate-800 sm:text-slate-600">{freqLabel}</span>
                            </div>

                            {controlMeta?.installmentAmount && controlMeta.installmentAmount > 0 && (
                              <>
                                <span aria-hidden="true" className="hidden sm:inline text-slate-300">
                                  ·
                                </span>
                                <div className="min-w-0">
                                  <span className="text-[10px] text-slate-400 sm:hidden block">Cuota Acordada</span>
                                  <span className="font-bold text-slate-900 tabular-nums">
                                    <span className="hidden sm:inline">Cuota: </span>L. {controlMeta.installmentAmount.toFixed(2)}
                                  </span>
                                </div>
                              </>
                            )}

                            <div className="text-slate-500 sm:ml-auto">
                              <span className="text-[10px] text-slate-400 sm:hidden block">Bitácora</span>
                              <button
                                type="button"
                                onClick={() => openControlModalForSale(sale)}
                                className="hover:underline cursor-pointer font-semibold sm:font-normal"
                                title="Ver bitácora de avisos y programar cobros"
                              >
                                {noticeCount > 0 ? (
                                  <span>
                                    Avisos: <strong className="text-slate-800">{noticeCount}</strong>
                                  </span>
                                ) : (
                                  <span>0 avisos</span>
                                )}
                              </button>
                            </div>
                          </div>

                          {controlMeta?.collectionNotes && (
                            <p className="text-[11px] text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/80 break-words">
                              📝 <strong>Nota de cobro:</strong> {controlMeta.collectionNotes}
                            </p>
                          )}

                          {!isPaid && (
                            <div className="space-y-2 pt-1">
                              {/* Direct 4 WhatsApp Collection Notice Buttons (Admin & Assigned Collector) */}
                              <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                                <span className="text-[10px] font-black uppercase tracking-wide text-emerald-950 flex items-center gap-1">
                                  <WhatsAppIcon className="w-3 h-3 fill-emerald-700 shrink-0" />
                                  <span>Enviar Aviso de Cobro por WhatsApp:</span>
                                </span>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSendCreditReminderWhatsApp(sale, 'preventive')
                                    }
                                    className="min-h-[38px] sm:min-h-0 px-2 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-bold text-[10px] flex items-center justify-center text-center cursor-pointer leading-tight"
                                  >
                                    Recordatorio Preventivo
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSendCreditReminderWhatsApp(sale, 'due_today')
                                    }
                                    className="min-h-[38px] sm:min-h-0 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 font-bold text-[10px] flex items-center justify-center text-center cursor-pointer leading-tight"
                                  >
                                    Hoy Toca Abono
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSendCreditReminderWhatsApp(sale, 'overdue')
                                    }
                                    className="min-h-[38px] sm:min-h-0 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-900 font-bold text-[10px] flex items-center justify-center text-center cursor-pointer leading-tight"
                                  >
                                    Cobro Vencido
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSendCreditReminderWhatsApp(sale, 'statement')
                                    }
                                    className="min-h-[38px] sm:min-h-0 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-[10px] flex items-center justify-center text-center cursor-pointer leading-tight"
                                  >
                                    Estado de Cuenta
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSaleForQuickSchedule(sale);
                                    setQuickScheduleFrequency(
                                      controlMeta?.paymentFrequency ||
                                        routeCollectorConfig.defaultPaymentFrequency ||
                                        'weekly'
                                    );
                                    setQuickScheduleDate(
                                      calculateNextDateByFrequency(
                                        controlMeta?.paymentFrequency,
                                        effectiveNextDate
                                      )
                                    );
                                    setQuickScheduleNote('');
                                  }}
                                  className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer text-center leading-tight"
                                >
                                  <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>Programar Cobro</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setSelectedSaleForGpsModal(sale)}
                                  className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] flex items-center justify-center gap-1 cursor-pointer shadow-2xs text-center leading-tight"
                                  title="Marcar o mover el punto exacto de la casa o negocio del cliente en el mapa"
                                >
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {typeof controlMeta?.customerGpsLat === 'number'
                                      ? 'Ver / Mover Pin'
                                      : 'Marcar en Mapa'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSaleForCollectorAlert(sale);
                                    setCollectorAlertType('customer_absent');
                                    setCollectorAlertMessage('');
                                    setCollectorAlertNextDate('');
                                  }}
                                  className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer text-center leading-tight"
                                >
                                  <Bell className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span>Alerta al Admin</span>
                                </button>

                                {(isAdminSession || isCurrentUserRouteCollector) && (
                                  <button
                                    type="button"
                                    onClick={() => openControlModalForSale(sale)}
                                    className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer text-center leading-tight"
                                    title="Configurar ruta, notas, avisos WhatsApp y bitácora de visitas"
                                  >
                                    <Settings className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span>
                                      {isAdminSession
                                        ? 'Configurar / Asignar'
                                        : 'Avisos y Bitácora'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ==================== COLLAPSIBLE PANEL 3: ITEMS SUMMARY ==================== */}
                      {openCreditCardsAccordion[sale.id]?.itemsList && (
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Artículo(s) en Deuda:
                            </span>
                            {isAdminSession && (
                              <button
                                type="button"
                                onClick={() => openControlModalForSale(sale)}
                                className={`text-[10px] font-black flex items-center gap-1 cursor-pointer ${
                                  isPricingPending
                                    ? 'px-2 py-0.5 rounded-md bg-amber-600 text-white hover:bg-amber-700'
                                    : 'text-indigo-700 hover:text-indigo-900 hover:underline'
                                }`}
                              >
                                <Pencil className="w-3 h-3 shrink-0" />
                                <span>
                                  {isPricingPending
                                    ? 'Agregar Costo y Precio'
                                    : 'Editar Artículo / Precios'}
                                </span>
                              </button>
                            )}
                          </div>
                          {(sale.items || []).map((it, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-2 text-slate-700 tabular-nums"
                            >
                              <span className="min-w-0 break-words leading-snug">
                                <strong>{it.quantity}x</strong> {it.name}
                              </span>
                              <span className="font-semibold shrink-0">
                                {isPricingPending && it.subtotal <= 0
                                  ? 'Precio por definir'
                                  : `L. ${it.subtotal.toFixed(2)}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ==================== COLLAPSIBLE PANEL 4: ABONOS HISTORY ==================== */}
                      {openCreditCardsAccordion[sale.id]?.abonosList && abonos.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Historial de Abonos Recibidos ({abonos.length})
                          </p>
                          <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                            {abonos.map((cp) => (
                              <div
                                key={cp.id}
                                className={`flex items-start sm:items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg tabular-nums border ${
                                  cp.isHistoricalPreApp
                                    ? 'bg-indigo-50/70 border-indigo-200'
                                    : 'bg-emerald-50/60 border-emerald-100'
                                }`}
                              >
                                <span className="text-slate-600 flex flex-wrap items-center gap-1 min-w-0 leading-snug">
                                  <span>
                                    {cp.date} (
                                    {cp.paymentMethod === 'cash'
                                      ? 'Efectivo'
                                      : cp.paymentMethod === 'transfer'
                                      ? 'Transf.'
                                      : 'Tarjeta'}
                                    {cp.receivedBy ? ` · ${cp.receivedBy}` : ''})
                                  </span>
                                  {cp.isHistoricalPreApp && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[9px]">
                                      Previo a la app
                                    </span>
                                  )}
                                  {cp.notes && (
                                    <span className="text-[10px] text-slate-400 italic break-words">
                                      · {cp.notes}
                                    </span>
                                  )}
                                </span>
                                <span className="font-bold text-emerald-700 shrink-0">
                                  + L. {cp.amount.toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                      {isPaid && (
                        <button
                          type="button"
                          onClick={() => setCancelledInvoiceSaleForModal(sale)}
                          className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95 whitespace-nowrap shrink-0"
                          title="Imprimir, descargar PDF o enviar por WhatsApp la Factura con sello CANCELADO"
                        >
                          <Receipt className="w-4 h-4 shrink-0" />
                          <span>Factura de Cancelado</span>
                        </button>
                      )}

                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => openAboneModalForSale(sale)}
                          className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                        >
                          <DollarSign className="w-4 h-4 shrink-0" />
                          <span>Registrar Abono</span>
                        </button>
                      )}

                      {!isPaid && onUpdateSale && (
                        <button
                          type="button"
                          onClick={() => openSettleCreditModal(sale)}
                          className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                          title="Dar por terminado el crédito y aplicar el saldo restante como descuento por pago en 3 meses"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Finiquitar (3m)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          isPaid
                            ? handleSendCancelledInvoiceWhatsApp(sale)
                            : handleSendCreditReminderWhatsApp(sale, 'statement')
                        }
                        className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                      >
                        <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                        <span>{isPaid ? 'WhatsApp Cancelado' : 'WhatsApp'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCreditSaleForPrintModal(sale)}
                        className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                        title="Imprimir o descargar en PDF el Estado de Cuenta del cliente"
                      >
                        <Printer className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Estado Cuenta</span>
                      </button>

                      {isStoreCreditContractEnabled(storeSettings) && (
                        <button
                          type="button"
                          onClick={() => setSelectedSaleForContract(sale)}
                          className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                          title="Ver, editar, imprimir o enviar el Contrato de Arrendamiento con Reserva de Dominio"
                        >
                          <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Contrato Crédito</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onViewSaleTicket(sale)}
                        className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                        title="Ver Factura Original"
                      >
                        <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Ver Factura</span>
                      </button>

                      {isAdminSession && onDeleteSale && (
                        <button
                          type="button"
                          onClick={() => openDeleteCreditModal(sale)}
                          className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                          title="Eliminar cuenta por cobrar (requiere contraseña de Administrador)"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Eliminar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ==================== MODAL 1: REGISTRAR ABONO + PROGRAMACIÓN AUTOMÁTICA DE SIGUIENTE COBRO ==================== */}
          {selectedSaleForAbone && aboneModalAnalytics && (
            <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden max-h-[92vh] flex flex-col">
                <div className="px-5 py-4 bg-amber-600 text-white flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-black text-sm sm:text-base">
                      Registrar Abono de Cliente
                    </h3>
                    <p className="text-xs text-amber-100">
                      {selectedSaleForAbone.customerName} • {selectedSaleForAbone.saleNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSaleForAbone(null)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleSubmitCreditAbone}
                  className="p-5 space-y-4 overflow-y-auto"
                >
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-amber-950 block">
                        Saldo Pendiente Actual:
                      </span>
                      <span className="text-[11px] text-amber-800 tabular-nums">
                        Total Deuda: L. {aboneModalAnalytics.totalSale.toFixed(2)} · Abonado: L.{' '}
                        {aboneModalAnalytics.paid.toFixed(2)}
                      </span>
                    </div>
                    <span className="text-lg font-black text-amber-800 tabular-nums">
                      L. {aboneModalAnalytics.balanceDue.toFixed(2)}
                    </span>
                  </div>

                  {/* Quick GPS capture option while collecting abono at customer's location */}
                  <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                    <div className="text-[11px] text-emerald-950">
                      <span className="font-black block">
                        📍 ¿Estás cobrando en el lugar del cliente?
                      </span>
                      <span className="text-emerald-800">
                        {aboneModalAnalytics.controlMeta?.customerAddressOrRoute ||
                          'Puedes guardar la dirección exacta con GPS desde aquí.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSaleForGpsModal(selectedSaleForAbone)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Capturar GPS</span>
                    </button>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="text-xs font-bold text-slate-700">
                        Monto del Abono (L.)
                      </label>
                      <div className="flex items-center gap-2">
                        {aboneModalAnalytics.controlMeta?.installmentAmount &&
                          aboneModalAnalytics.controlMeta.installmentAmount <=
                            aboneModalAnalytics.balanceDue && (
                            <button
                              type="button"
                              onClick={() =>
                                setAboneAmount(
                                  aboneModalAnalytics.controlMeta!.installmentAmount!.toFixed(2)
                                )
                              }
                              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Usar cuota (L.{' '}
                              {aboneModalAnalytics.controlMeta.installmentAmount.toFixed(2)})
                            </button>
                          )}
                        {canViewCostsAndProfits &&
                          !aboneModalAnalytics.isCostRecovered &&
                          aboneModalAnalytics.costRemainingToRecover <=
                            aboneModalAnalytics.balanceDue && (
                            <button
                              type="button"
                              onClick={() =>
                                setAboneAmount(
                                  aboneModalAnalytics.costRemainingToRecover.toFixed(2)
                                )
                              }
                              className="text-[11px] font-bold text-slate-700 hover:underline cursor-pointer"
                            >
                              Cubrir costo faltante (L.{' '}
                              {aboneModalAnalytics.costRemainingToRecover.toFixed(2)})
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() =>
                            setAboneAmount(aboneModalAnalytics.balanceDue.toFixed(2))
                          }
                          className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                        >
                          Liquidar todo
                        </button>
                      </div>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={aboneAmount}
                      onChange={(e) => setAboneAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
                    />
                  </div>

                  {/* Balance Projection */}
                  <div className="p-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-bold">
                      <span>Proyección tras este abono:</span>
                      <span className="tabular-nums text-emerald-700">
                        Total Abonado: L. {simulatedNewPaid.toFixed(2)} / L.{' '}
                        {aboneModalAnalytics.totalSale.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/60 tabular-nums">
                      <span className="text-slate-600 font-semibold">
                        Nuevo Saldo Pendiente del Cliente:
                      </span>
                      <span className="text-sm font-black text-amber-800">
                        L. {simulatedNewBalance.toFixed(2)}
                      </span>
                    </div>
                    {canViewCostsAndProfits && (
                      <div className="pt-1 border-t border-slate-200/60 text-[11px]">
                        {simulatedIsCostRecovered ? (
                          <span className="font-bold text-emerald-700">
                            ✓ Precio Costo (L. {aboneModalAnalytics.totalCost.toFixed(2)}) cubierto
                            • Ganancia en mano: L. {simulatedRealizedProfit.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-amber-900">
                            Faltarán <strong>L. {simulatedCostRemaining.toFixed(2)}</strong> para
                            recuperar el Precio Costo.
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Método de Pago del Abono
                    </label>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {(['cash', 'transfer', 'card'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setAboneMethod(m)}
                          className={`py-2 px-2 rounded-xl font-bold border cursor-pointer ${
                            aboneMethod === m
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {m === 'cash'
                            ? 'Efectivo'
                            : m === 'transfer'
                            ? 'Transferencia'
                            : 'Tarjeta'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Schedule Next Payment Alert inside Abono Modal (Auto-Calculated + Manual) */}
                  {simulatedNewBalance > 0.01 && (
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div>
                          <label className="text-xs font-black text-amber-950 block">
                            📅 Programar Siguiente Cobro (Alerta Automática)
                          </label>
                          <span className="text-[10px] text-amber-800 block">
                            ⚡ La app calculó automáticamente la siguiente fecha según la frecuencia estimada; puedes ajustarla si el cliente pidió otra fecha.
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setAboneNextDate(addDaysToIso(1))}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                          Mañana (+1d)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAboneNextDate(addDaysToIso(7))}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                          Semanal (+7d)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAboneNextDate(addDaysToIso(15))}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                          Quincenal (+15d)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAboneNextDate(addDaysToIso(30))}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                          Mensual (+30d)
                        </button>
                      </div>

                      <input
                        type="date"
                        value={aboneNextDate}
                        onChange={(e) => setAboneNextDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-black text-slate-900"
                      />
                    </div>
                  )}

                  {isAdminSession && (
                    <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 space-y-2">
                      <label className="flex items-start gap-2 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={aboneIsHistorical}
                          onChange={(e) => setAboneIsHistorical(e.target.checked)}
                          className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div>
                          <span className="font-black text-indigo-950 block">
                            📜 Es un abono histórico anterior a la app
                          </span>
                          <span className="text-[11px] text-indigo-800">
                            Se guardará con la fecha anterior que elijas y <strong>no sumará</strong> efectivo al Arqueo de Caja de hoy.
                          </span>
                        </div>
                      </label>
                      {aboneIsHistorical && (
                        <div>
                          <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                            Fecha real en que se recibió este abono
                          </label>
                          <input
                            type="date"
                            value={aboneCustomDate}
                            onChange={(e) => setAboneCustomDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 text-xs font-bold text-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nota / Referencia de Ruta (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Abono cobrado en ruta por visita domiciliaria..."
                      value={aboneNotes}
                      onChange={(e) => setAboneNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSaleForAbone(null)}
                      className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingAbone}
                      className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer shadow-md"
                    >
                      {isSubmittingAbone ? 'Guardando...' : 'Confirmar Abono'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ==================== MODAL 1B: FINIQUITAR CRÉDITO (PAGO EN 3 MESES CON DESCUENTO) ==================== */}
          {selectedSaleForSettle && (() => {
            const settleAnalytics = getSaleCreditAnalytics(selectedSaleForSettle);
            const currentBal = settleAnalytics.balanceDue;
            const currentPaid = settleAnalytics.paid;
            const saleTs = Number(selectedSaleForSettle.timestamp) || Date.now();
            const daysElapsed = Math.max(0, Math.floor((Date.now() - saleTs) / 86400000));
            const isWithin3Months = daysElapsed <= 92;
            const cashTarget = Number(selectedSaleForSettle.cashPriceTotal) || 0;
            const cashRemaining =
              cashTarget > 0
                ? Math.max(0, Number((cashTarget - currentPaid).toFixed(2)))
                : null;
            const rawPayoff =
              settlePayoffInput.trim() === '' ? 0 : parseFloat(settlePayoffInput);
            const validPayoff =
              Number.isFinite(rawPayoff) && rawPayoff >= 0
                ? Math.min(currentBal, Number(rawPayoff.toFixed(2)))
                : 0;
            const previewDiscount = settlePaidWithin3Months
              ? Math.max(0, Number((currentBal - validPayoff).toFixed(2)))
              : 0;
            const previewCollectedFinal = Number((currentPaid + validPayoff).toFixed(2));
            const previewBlocked = !settlePaidWithin3Months && currentBal - validPayoff > 0.01;

            return (
              <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[155] animate-fade-in">
                <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col border border-slate-200 animate-modal-in">
                  <div className="px-4 sm:px-5 py-3.5 bg-teal-700 text-white flex items-center justify-between shrink-0">
                    <div className="min-w-0 pr-2">
                      <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Finiquitar / Terminar Crédito
                      </h3>
                      <p className="text-xs text-teal-100 truncate">
                        {selectedSaleForSettle.customerName} • {selectedSaleForSettle.saleNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSaleForSettle(null)}
                      className="p-2 rounded-lg hover:bg-white/15 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <form
                    onSubmit={handleConfirmSettleCredit}
                    className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1"
                  >
                    {/* Resumen actual */}
                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Crédito
                        </span>
                        <span className="text-xs sm:text-sm font-black text-slate-800 tabular-nums">
                          L. {settleAnalytics.totalSale.toFixed(2)}
                        </span>
                      </div>
                      <div className="border-x border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Abonado
                        </span>
                        <span className="text-xs sm:text-sm font-black text-emerald-700 tabular-nums">
                          L. {currentPaid.toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Pendiente
                        </span>
                        <span className="text-xs sm:text-sm font-black text-amber-700 tabular-nums">
                          L. {currentBal.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Tiempo transcurrido */}
                    <div
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        isWithin3Months
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span className="font-semibold">
                        Tiempo desde compra: <strong>{daysElapsed} días</strong>
                      </span>
                      <span
                        className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                          isWithin3Months
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {isWithin3Months ? 'Dentro de 3 meses' : 'Más de 3 meses'}
                      </span>
                    </div>

                    {/* Opción: Pagado en 3 meses -> saldo restante queda como descuento */}
                    <label className="flex items-start gap-2.5 p-3 rounded-xl border-2 border-teal-200 bg-teal-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settlePaidWithin3Months}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSettlePaidWithin3Months(checked);
                          if (!checked) {
                            setSettlePayoffInput(currentBal.toFixed(2));
                          }
                        }}
                        className="mt-0.5 w-4 h-4 accent-teal-600 rounded cursor-pointer shrink-0"
                      />
                      <span className="text-xs leading-snug text-teal-950">
                        <strong className="block font-black">
                          Pagado en 3 meses — el saldo restante queda como descuento
                        </strong>
                        <span className="text-[11px] text-teal-800 block mt-0.5">
                          Cierra el crédito en L. 0.00 y registra la diferencia pendiente como
                          descuento por pronto pago.
                        </span>
                      </span>
                    </label>

                    {/* Monto final cobrado hoy */}
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Pago recibido hoy para finiquitar (L.)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={currentBal}
                        value={settlePayoffInput}
                        onChange={(e) => setSettlePayoffInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-base font-black text-slate-900 focus:ring-2 focus:ring-teal-500 outline-none tabular-nums"
                      />

                      {settlePaidWithin3Months && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          <button
                            type="button"
                            onClick={() => setSettlePayoffInput('0.00')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-bold text-[11px] cursor-pointer"
                          >
                            L. 0.00 (Todo a descuento)
                          </button>
                          {cashRemaining !== null && cashRemaining < currentBal - 0.01 && (
                            <button
                              type="button"
                              onClick={() => setSettlePayoffInput(cashRemaining.toFixed(2))}
                              className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 text-teal-900 font-bold text-[11px] cursor-pointer"
                            >
                              Restante contado (L. {cashRemaining.toFixed(2)})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSettlePayoffInput(currentBal.toFixed(2))}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                          >
                            Saldo total (L. {currentBal.toFixed(2)})
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Método de pago (solo si hay pago hoy > 0) */}
                    {validPayoff > 0.005 && (
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Método de pago recibido hoy
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(['cash', 'transfer', 'card'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSettleMethod(m)}
                              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                                settleMethod === m
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {m === 'cash'
                                ? 'Efectivo'
                                : m === 'transfer'
                                ? 'Transferencia'
                                : 'Tarjeta'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Vista previa del finiquito */}
                    <div className="p-3 rounded-xl bg-slate-900 text-white space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-300">Cobro recibido hoy:</span>
                        <span className="font-bold tabular-nums">L. {validPayoff.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between text-emerald-300">
                        <span className="font-semibold">
                          Descuento aplicado (saldo restante):
                        </span>
                        <span className="font-black tabular-nums">
                          - L. {previewDiscount.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-white/15 pt-1.5">
                        <span className="text-slate-300">Total cobrado final:</span>
                        <span className="font-black tabular-nums">
                          L. {previewCollectedFinal.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-teal-300 font-bold">Nuevo saldo pendiente:</span>
                        <span className="font-black text-teal-300 tabular-nums">
                          L. 0.00 · CRÉDITO TERMINADO
                        </span>
                      </div>
                    </div>

                    {previewBlocked && (
                      <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Activa &ldquo;Pagado en 3 meses&rdquo; para dejar los L.{' '}
                        {(currentBal - validPayoff).toFixed(2)} restantes como descuento, o ingresa
                        el saldo completo.
                      </p>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Nota / Observación (Opcional)
                      </label>
                      <input
                        type="text"
                        value={settleNotes}
                        onChange={(e) => setSettleNotes(e.target.value)}
                        placeholder="Ej: Cliente canceló en 3 meses, autorizado finiquito"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedSaleForSettle(null)}
                        className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingSettle || previewBlocked}
                        className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-black text-xs cursor-pointer shadow-md"
                      >
                        {isSubmittingSettle ? 'Finiquitando...' : 'Confirmar Finiquito'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            );
          })()}

          {/* ==================== MODAL 2: CONFIGURAR CUENTA, COBRADOR DE RUTA, ALERTA Y BITÁCORA ==================== */}
          {selectedSaleForControl && controlModalAnalytics && (
            <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[150]">
              <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden max-h-[92vh] sm:max-h-[88vh] flex flex-col border border-slate-200">
                <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-black text-sm sm:text-base">
                      Configuración de Cuenta por Cobrar, Ruta y Alertas
                    </h3>
                    <p className="text-xs text-slate-300">
                      {selectedSaleForControl.customerName} • {selectedSaleForControl.saleNumber} •
                      Venta Total: L. {controlModalAnalytics.totalSale.toFixed(2)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSaleForControl(null)}
                    className="p-2 rounded-lg hover:bg-white/15 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label="Cerrar"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 sm:p-5 overflow-y-auto scroll-container flex-1 space-y-5">
                  <form
                    id="credit-control-form"
                    onSubmit={handleSaveCreditAccountControl}
                    className="space-y-4"
                  >
                    {/* Section A: Assign Route Collector & Customer Route Address */}
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                      <span className="text-xs font-black text-amber-950 block">
                        1. Asignación de Cobrador de Ruta y Dirección del Cliente
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Cobrador de Ruta Responsable
                          </label>
                          <select
                            value={ctrlAssignedCollectorUsername}
                            disabled={!isAdminSession}
                            onChange={(e) => setCtrlAssignedCollectorUsername(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl bg-white disabled:bg-slate-100 disabled:text-slate-600 border border-amber-300 text-xs font-bold text-slate-900"
                          >
                            <option value="">-- Todos / Sin cobrador específico --</option>
                            {collaboratorUsers.map((col) => (
                              <option key={col.id} value={col.username}>
                                🛵 {col.name} (@{col.username})
                                {col.salesPermissions?.isRouteCollector ? ' [Cobrador Activo]' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                            <label className="block text-[11px] font-bold text-slate-700">
                              Dirección / Zona / Ruta del Cliente
                            </label>
                            <div className="flex items-center gap-1.5">
                              {selectedSaleForControl && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedSaleForGpsModal(selectedSaleForControl)}
                                  className="px-2 py-0.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-black text-[10px] flex items-center gap-1 cursor-pointer shadow-2xs"
                                  title="Abrir el mapa interactivo para marcar o mover el punto del cliente"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>🗺️ Marcar en Mapa</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isCapturingInlineGps}
                                onClick={() => handleCaptureInlineGpsForField('control')}
                                className="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] flex items-center gap-1 cursor-pointer"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>
                                  {isCapturingInlineGps ? 'GPS...' : 'Mi GPS'}
                                </span>
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            placeholder="Ej. Barrio El Centro, 2 cuadras al sur..."
                            value={ctrlCustomerAddressOrRoute}
                            onChange={(e) => setCtrlCustomerAddressOrRoute(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-slate-900"
                          />
                          {selectedSaleForControl &&
                            typeof creditAccountControls[selectedSaleForControl.id]?.customerGpsLat ===
                              'number' &&
                            typeof creditAccountControls[selectedSaleForControl.id]?.customerGpsLng ===
                              'number' && (
                              <p className="text-[10px] font-bold text-emerald-700 mt-1 tabular-nums">
                                ✓ Pin guardado en mapa:{' '}
                                {creditAccountControls[
                                  selectedSaleForControl.id
                                ].customerGpsLat!.toFixed(5)}
                                ,{' '}
                                {creditAccountControls[
                                  selectedSaleForControl.id
                                ].customerGpsLng!.toFixed(5)}
                              </p>
                            )}
                        </div>
                      </div>
                    </div>

                    {/* Section B: Article, Cost & Credit Sale Price Configuration (Admin) */}
                    {canViewCostsAndProfits && (
                      <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-black text-slate-900">
                            2. Artículo, Precio Costo y Precio de Venta al Crédito
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCtrlCustomCost(
                                controlModalAnalytics.calculatedItemsCost.toFixed(2)
                              )
                            }
                            className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Usar costo de inventario (L.{' '}
                            {controlModalAnalytics.calculatedItemsCost.toFixed(2)})
                          </button>
                        </div>

                        {isAdminSession && (
                          <div className="p-2.5 rounded-xl bg-white border border-emerald-200/80 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Buscar / Vincular de Inventario (Opcional)
                                </label>
                                <input
                                  type="text"
                                  placeholder="Buscar por nombre o código..."
                                  value={ctrlProductSearch}
                                  onChange={(e) => setCtrlProductSearch(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Seleccionar Artículo ({filteredInventoryForControl.length})
                                </label>
                                <select
                                  value={ctrlLinkedProductId}
                                  onChange={(e) => {
                                    const pid = e.target.value;
                                    setCtrlLinkedProductId(pid);
                                    const prod = inventory.find((p) => p.id === pid);
                                    if (prod) {
                                      setCtrlItemName(prod.name);
                                      setCtrlItemCode(prod.code);
                                      if (Number(prod.cost) > 0) {
                                        setCtrlCustomCost(String(Number(prod.cost)));
                                      }
                                      const suggestedCredit =
                                        prod.creditPrice && prod.creditPrice > 0
                                          ? prod.creditPrice
                                          : prod.price;
                                      if (suggestedCredit > 0) {
                                        setCtrlCreditSalePrice(String(suggestedCredit));
                                        setCtrlLeavePricingPending(false);
                                      }
                                    }
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900"
                                >
                                  <option value="">-- Artículo manual / sin vincular --</option>
                                  {filteredInventoryForControl.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({p.code}) — Costo: L. {Number(p.cost || 0).toFixed(2)} / Créd: L.{' '}
                                      {Number(p.creditPrice || p.price || 0).toFixed(2)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  Nombre / Descripción del Artículo
                                </label>
                                <input
                                  type="text"
                                  placeholder="Ej. Juego de Sala, Refrigeradora..."
                                  value={ctrlItemName}
                                  onChange={(e) => setCtrlItemName(e.target.value)}
                                  className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  Código (Opcional)
                                </label>
                                <input
                                  type="text"
                                  placeholder="Ej. ART-001"
                                  value={ctrlItemCode}
                                  onChange={(e) => setCtrlItemCode(e.target.value)}
                                  className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {isAdminSession && (
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Precio de Venta al Crédito (L.)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="0.00"
                                value={ctrlCreditSalePrice}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCtrlCreditSalePrice(val);
                                  if ((parseFloat(val) || 0) > 0) {
                                    setCtrlLeavePricingPending(false);
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl bg-white border border-amber-400 text-sm font-black text-slate-900 tabular-nums"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Precio Costo Total (L.)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={ctrlCustomCost}
                              onChange={(e) => setCtrlCustomCost(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm font-black text-slate-900 tabular-nums"
                            />
                          </div>

                          <div className="p-2.5 rounded-xl bg-white border border-emerald-200 flex flex-col justify-center">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              Ganancia / Nuevo Saldo
                            </span>
                            {(() => {
                              const previewSalePrice = isAdminSession
                                ? Math.max(0, parseFloat(ctrlCreditSalePrice) || 0)
                                : controlModalAnalytics.totalSale;
                              const previewCost = Math.max(0, parseFloat(ctrlCustomCost) || 0);
                              const previewProfit = Math.max(0, previewSalePrice - previewCost);
                              const previewPaid = Math.max(
                                0,
                                Number(selectedSaleForControl.amountPaid) || 0
                              );
                              const previewBalance = Math.max(0, previewSalePrice - previewPaid);
                              return ctrlLeavePricingPending && previewSalePrice <= 0 ? (
                                <span className="text-xs font-black text-amber-700">
                                  Pendiente de definir precios
                                </span>
                              ) : (
                                <>
                                  <span className="text-sm font-black text-emerald-700 tabular-nums">
                                    Ganancia: L. {previewProfit.toFixed(2)}
                                  </span>
                                  <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                                    Saldo actual: L. {previewBalance.toFixed(2)}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        {isAdminSession && (
                          <div className="space-y-2 pt-1">
                            <label className="flex items-start gap-2 cursor-pointer text-[11px] font-semibold text-amber-900">
                              <input
                                type="checkbox"
                                checked={ctrlLeavePricingPending}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setCtrlLeavePricingPending(checked);
                                  if (checked) {
                                    setCtrlCreditSalePrice('');
                                  }
                                }}
                                className="mt-0.5 rounded border-amber-400 text-amber-600"
                              />
                              <span>
                                Mantener Precio Costo y Precio de Venta al Crédito pendientes por definir
                              </span>
                            </label>

                            {selectedSaleForControl.isHistoricalPreApp ? (
                              <p className="text-[11px] font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5">
                                📜 Crédito ya existente: este artículo y sus precios no suman ni restan del Inventario actual.
                              </p>
                            ) : (
                              onSaveProduct && (
                                <label className="flex items-start gap-2 cursor-pointer text-[11px] font-semibold text-emerald-900">
                                  <input
                                    type="checkbox"
                                    checked={ctrlAlsoSaveToInventory}
                                    onChange={(e) => setCtrlAlsoSaveToInventory(e.target.checked)}
                                    className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                                  />
                                  <span>
                                    {ctrlLinkedProductId
                                      ? 'Actualizar también el Precio Costo y Precio Crédito de este artículo en Inventario'
                                      : 'Guardar también este artículo nuevo y sus precios en mi Inventario (con stock 0)'}
                                  </span>
                                </label>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Section C: Payment Alert & Schedule */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <span className="text-xs font-black text-slate-900 block">
                        3. Programación de Fecha Estimada y Alerta de Próximo Cobro
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Fecha Próximo Cobro
                          </label>
                          <input
                            type="date"
                            value={ctrlNextPaymentDate}
                            onChange={(e) => setCtrlNextPaymentDate(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Frecuencia Estimada
                          </label>
                          <select
                            value={ctrlFrequency}
                            onChange={(e) =>
                              setCtrlFrequency(
                                e.target.value as
                                  | 'weekly'
                                  | 'biweekly'
                                  | 'monthly'
                                  | 'daily'
                                  | 'custom'
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                          >
                            <option value="daily">Diario (cada día)</option>
                            <option value="weekly">Semanal (cada 7 días)</option>
                            <option value="biweekly">Quincenal (cada 15 días)</option>
                            <option value="monthly">Mensual (cada 30 días)</option>
                            <option value="custom">Personalizado</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Cuota Acordada (L.)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Ej. 500.00"
                            value={ctrlInstallmentAmount}
                            onChange={(e) => setCtrlInstallmentAmount(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 font-semibold">Programar rápido:</span>
                        <button
                          type="button"
                          onClick={() => setCtrlNextPaymentDate(getLocalTodayIso())}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCtrlNextPaymentDate(addDaysToIso(7));
                            setCtrlFrequency('weekly');
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          +7 días (Semanal)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCtrlNextPaymentDate(addDaysToIso(15));
                            setCtrlFrequency('biweekly');
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          +15 días (Quincenal)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCtrlNextPaymentDate(addDaysToIso(30));
                            setCtrlFrequency('monthly');
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          +30 días (Mensual)
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Acuerdos / Notas de Cobro
                        </label>
                        <input
                          type="text"
                          placeholder="Ej. Paga los sábados al cobrador en ruta..."
                          value={ctrlNotes}
                          onChange={(e) => setCtrlNotes(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingControl}
                        className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs cursor-pointer shadow-sm"
                      >
                        {isSavingControl
                          ? 'Guardando...'
                          : 'Guardar Configuración de Cuenta y Ruta'}
                      </button>
                    </div>
                  </form>

                  {/* Section D: Send & Log Collection Notices */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <span className="text-xs font-black text-slate-900 block">
                      4. Enviar Aviso de Cobro por WhatsApp o Registrar Visita
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCreditReminderWhatsApp(selectedSaleForControl, 'preventive')
                        }
                        className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-bold text-[11px] text-center cursor-pointer"
                      >
                        Recordatorio Preventivo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCreditReminderWhatsApp(selectedSaleForControl, 'due_today')
                        }
                        className="p-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-[11px] text-center cursor-pointer"
                      >
                        Aviso: Hoy Toca Abono
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCreditReminderWhatsApp(selectedSaleForControl, 'overdue')
                        }
                        className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 font-bold text-[11px] text-center cursor-pointer"
                      >
                        Aviso Cobro Vencido
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCreditReminderWhatsApp(selectedSaleForControl, 'statement')
                        }
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold text-[11px] text-center cursor-pointer"
                      >
                        Estado de Cuenta
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <span className="text-[11px] font-bold text-slate-700 block">
                        Registrar aviso realizado por Llamada o Visita en Ruta:
                      </span>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={manualNoticeChannel}
                          onChange={(e) =>
                            setManualNoticeChannel(e.target.value as 'call' | 'in_person')
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
                        >
                          <option value="call">Llamada Telefónica</option>
                          <option value="in_person">Visita en Ruta / En Persona</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Ej. Se visitó y confirmó abono para mañana..."
                          value={manualNoticeNote}
                          onChange={(e) => setManualNoticeNote(e.target.value)}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const note =
                              manualNoticeNote.trim() ||
                              (manualNoticeChannel === 'call'
                                ? 'Aviso de cobro vía llamada telefónica'
                                : 'Visita de cobro en persona');
                            await recordCollectionNoticeLog(
                              selectedSaleForControl,
                              'preventive',
                              manualNoticeChannel,
                              note
                            );
                            setManualNoticeNote('');
                            showToast('Aviso de cobro registrado en la bitácora.', 'success');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer whitespace-nowrap"
                        >
                          Registrar Aviso
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold uppercase text-slate-400 block">
                        Bitácora de Avisos Enviados ({controlModalAnalytics.notices.length})
                      </span>
                      {controlModalAnalytics.notices.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">
                          Aún no se han registrado avisos de cobro para esta cuenta.
                        </p>
                      ) : (
                        <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                          {controlModalAnalytics.notices.map((ntc) => (
                            <div
                              key={ntc.id}
                              className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-bold text-slate-800">
                                  {ntc.channel === 'whatsapp'
                                    ? 'WhatsApp'
                                    : ntc.channel === 'call'
                                    ? 'Llamada'
                                    : 'En Persona'}{' '}
                                  — {ntc.note || ntc.notes}
                                </span>
                                <span className="text-slate-400 block">
                                  Por: {ntc.sentBy} · {ntc.date || ntc.dateFormatted}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Sticky Footer with Cancel and Save Buttons */}
                <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSaleForControl(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer min-h-[40px]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isSavingControl}
                    onClick={() => {
                      const form = document.getElementById('credit-control-form') as HTMLFormElement | null;
                      if (form) {
                        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
                      } else {
                        setSelectedSaleForControl(null);
                      }
                    }}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-black text-xs cursor-pointer shadow-md min-h-[40px] flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isSavingControl ? 'Guardando...' : 'Guardar Configuración'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MODAL 3: PROGRAMAR SIGUIENTE COBRO RÁPIDO (COBRADOR / ADMIN) ==================== */}
          {selectedSaleForQuickSchedule && (
            <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
                <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                  <div>
                    <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-amber-400" />
                      <span>Programar Siguiente Cobro</span>
                    </h3>
                    <p className="text-xs text-slate-300">
                      {selectedSaleForQuickSchedule.customerName} •{' '}
                      {selectedSaleForQuickSchedule.saleNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSaleForQuickSchedule(null)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleQuickScheduleNextDate} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Frecuencia Estimada de Cobro
                    </label>
                    <select
                      value={quickScheduleFrequency}
                      onChange={(e) => {
                        const freq = e.target.value as
                          | 'daily'
                          | 'weekly'
                          | 'biweekly'
                          | 'monthly'
                          | 'custom';
                        setQuickScheduleFrequency(freq);
                        if (freq !== 'custom') {
                          setQuickScheduleDate(calculateNextDateByFrequency(freq));
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900"
                    >
                      <option value="daily">Diario (+1 día)</option>
                      <option value="weekly">Semanal (+7 días)</option>
                      <option value="biweekly">Quincenal (+15 días)</option>
                      <option value="monthly">Mensual (+30 días)</option>
                      <option value="custom">Fecha personalizada</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-700">
                        Fecha del Próximo Cobro
                      </label>
                      <div className="flex items-center gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setQuickScheduleDate(addDaysToIso(1))}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          Mañana
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickScheduleDate(addDaysToIso(7))}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          +7d
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickScheduleDate(addDaysToIso(15))}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          +15d
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickScheduleDate(addDaysToIso(30))}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          +30d
                        </button>
                      </div>
                    </div>
                    <input
                      type="date"
                      required
                      value={quickScheduleDate}
                      onChange={(e) => setQuickScheduleDate(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-amber-300 text-sm font-black text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Motivo / Nota para el Administrador (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Cliente pidió que pasemos el próximo sábado..."
                      value={quickScheduleNote}
                      onChange={(e) => setQuickScheduleNote(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSaleForQuickSchedule(null)}
                      className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingQuickSchedule}
                      className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs cursor-pointer shadow-md"
                    >
                      {isSavingQuickSchedule ? 'Guardando...' : 'Guardar Fecha de Cobro'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ==================== MODAL 4: ENVIAR ALERTA DE COBRADOR AL ADMINISTRADOR ==================== */}
          {selectedSaleForCollectorAlert && (
            <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
                <div className="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
                  <div>
                    <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5">
                      <Bell className="w-4 h-4" />
                      <span>Enviar Alerta al Administrador</span>
                    </h3>
                    <p className="text-xs text-rose-100">
                      Cliente: {selectedSaleForCollectorAlert.customerName} •{' '}
                      {selectedSaleForCollectorAlert.saleNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSaleForCollectorAlert(null)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSendCollectorAlertToAdmin} className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Selecciona el Tipo de Alerta de Ruta
                    </label>
                    <div className="space-y-1.5">
                      {(
                        [
                          {
                            id: 'customer_absent',
                            label: '🏠 Cliente no se encontraba en domicilio / negocio',
                          },
                          {
                            id: 'promise_to_pay',
                            label: '🤝 Cliente prometió pagar en nueva fecha acordada',
                          },
                          {
                            id: 'rescheduled_date',
                            label: '📅 Solicita reprogramar fecha de cobro',
                          },
                          {
                            id: 'refused_or_issue',
                            label: '🚨 Inconveniente / Negativa de pago (Requiere Admin)',
                          },
                          {
                            id: 'custom_report',
                            label: '📝 Otro reporte o nota para el Administrador',
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCollectorAlertType(opt.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            collectorAlertType === opt.id
                              ? 'bg-rose-50 border-rose-500 text-rose-950 shadow-2xs'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Programar / Actualizar Fecha de Siguiente Cobro (Opcional)
                    </label>
                    <input
                      type="date"
                      value={collectorAlertNextDate}
                      onChange={(e) => setCollectorAlertNextDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Detalle o Mensaje para el Administrador
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Escribe cualquier detalle de la visita o acuerdo con el cliente..."
                      value={collectorAlertMessage}
                      onChange={(e) => setCollectorAlertMessage(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSaleForCollectorAlert(null)}
                      className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSendingCollectorAlert}
                      className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer shadow-md"
                    >
                      {isSendingCollectorAlert ? 'Enviando...' : '📣 Enviar Alerta al Admin'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ==================== MODAL 5: PANEL DEL ADMINISTRADOR PARA CONFIGURAR COBRADORES Y REGLAS ==================== */}
          {showAdminCollectorConfigModal && isAdminSession && (
            <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden max-h-[92vh] flex flex-col">
                <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                      <Settings className="w-4 h-4 text-amber-400" />
                      <span>Panel del Administrador: Configurar Cobradores de Ruta y Reglas</span>
                    </h3>
                    <p className="text-xs text-slate-300">
                      Elige a qué colaborador(es) activar el Panel Exclusivo de Cliente por Cobrar y configura las reglas automáticas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdminCollectorConfigModal(false)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-5">
                  {/* 1. Collaborator Route Collector Selector */}
                  <div className="space-y-3">
                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-slate-900">
                        1. Colaboradores con Panel Exclusivo de Cobrador de Ruta
                      </h4>
                      <p className="text-xs text-slate-500">
                        Activa el interruptor en el colaborador que desees convertir en Cobrador de Ruta. Podrá ver las deudas, registrar abonos, programar cobros y enviarte alertas.
                      </p>
                    </div>

                    {collaboratorUsers.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        No tienes colaboradores creados aún. Ve al módulo <strong>Usuarios</strong> en el menú lateral para crear un colaborador.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {collaboratorUsers.map((collab) => {
                          const isEnabled =
                            Boolean(collab.salesPermissions?.isRouteCollector) ||
                            (routeCollectorConfig.enabledCollectorUsernames || []).includes(
                              collab.username.trim().toLowerCase()
                            );
                          const scope =
                            collab.salesPermissions?.routeCollectorScope === 'assigned'
                              ? 'assigned'
                              : 'all';

                          return (
                            <div
                              key={collab.id}
                              className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                isEnabled
                                  ? 'bg-amber-50/70 border-amber-300'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-slate-900 text-xs sm:text-sm">
                                    {collab.name}
                                  </span>
                                  <span className="font-mono text-xs text-slate-500">
                                    @{collab.username}
                                  </span>
                                  {isEnabled && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                                      🛵 Cobrador Activo
                                    </span>
                                  )}
                                </div>
                                {isEnabled && (
                                  <div className="flex items-center gap-2 mt-2 text-[11px]">
                                    <span className="text-slate-600 font-semibold">Alcance:</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleCollaboratorRouteCollector(collab, true, 'all')
                                      }
                                      className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                                        scope === 'all'
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-white text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      Ver todas las deudas
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleCollaboratorRouteCollector(
                                          collab,
                                          true,
                                          'assigned'
                                        )
                                      }
                                      className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                                        scope === 'assigned'
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-white text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      Solo deudas asignadas a él
                                    </button>
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleCollaboratorRouteCollector(collab, !isEnabled, scope)
                                }
                                className={`px-3.5 py-2 rounded-xl font-black text-xs cursor-pointer transition-all shrink-0 ${
                                  isEnabled
                                    ? 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                                }`}
                              >
                                {isEnabled
                                  ? 'Quitar Panel de Cobrador'
                                  : '🛵 Activar Panel Cobrador'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Global Automatic Rules */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <h4 className="text-xs sm:text-sm font-black text-slate-900">
                      2. Reglas Automáticas de Programación de Cobro y Alertas
                    </h4>

                    <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={routeCollectorConfig.autoCalculateNextDateOnAbone}
                        onChange={async (e) => {
                          await onSavePOSFinanceData({
                            ...posFinanceData,
                            routeCollectorConfig: {
                              ...routeCollectorConfig,
                              autoCalculateNextDateOnAbone: e.target.checked,
                            },
                            updatedAt: Date.now(),
                          });
                        }}
                        className="mt-0.5 rounded text-amber-600 w-4 h-4"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">
                          Programar automáticamente el siguiente cobro según la fecha/frecuencia estimada
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Al registrar un abono, la app calcula y propone automáticamente la siguiente fecha (+1 día Diario, +7 días Semanal, +15 días Quincenal, +30 días Mensual).
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={routeCollectorConfig.notifyAdminOnEveryAbone}
                        onChange={async (e) => {
                          await onSavePOSFinanceData({
                            ...posFinanceData,
                            routeCollectorConfig: {
                              ...routeCollectorConfig,
                              notifyAdminOnEveryAbone: e.target.checked,
                            },
                            updatedAt: Date.now(),
                          });
                        }}
                        className="mt-0.5 rounded text-amber-600 w-4 h-4"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">
                          Recibir alerta automática cada vez que el Cobrador registre un Abono o reprograme fecha
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Envía una notificación inmediata a tu Bandeja de Alertas de Administrador.
                        </span>
                      </div>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Frecuencia Predeterminada para Nuevas Deudas
                        </label>
                        <select
                          value={routeCollectorConfig.defaultPaymentFrequency}
                          onChange={async (e) => {
                            await onSavePOSFinanceData({
                              ...posFinanceData,
                              routeCollectorConfig: {
                                ...routeCollectorConfig,
                                defaultPaymentFrequency: e.target.value as
                                  | 'daily'
                                  | 'weekly'
                                  | 'biweekly'
                                  | 'monthly',
                              },
                              updatedAt: Date.now(),
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                        >
                          <option value="daily">Diario (cada día)</option>
                          <option value="weekly">Semanal (cada 7 días)</option>
                          <option value="biweekly">Quincenal (cada 15 días)</option>
                          <option value="monthly">Mensual (cada 30 días)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Días de Anticipación para Alerta de Próximo Cobro
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="15"
                          value={routeCollectorConfig.upcomingAlertDays}
                          onChange={async (e) => {
                            const days = Math.max(1, Math.min(15, parseInt(e.target.value, 10) || 3));
                            await onSavePOSFinanceData({
                              ...posFinanceData,
                              routeCollectorConfig: {
                                ...routeCollectorConfig,
                                upcomingAlertDays: days,
                              },
                              updatedAt: Date.now(),
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAdminCollectorConfigModal(false)}
                    className="px-5 py-2 rounded-xl bg-slate-900 text-white font-black text-xs cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== MODAL 6: BANDEJA DE ALERTAS DE COBRADORES DE RUTA (ADMIN) ==================== */}
          {showAdminAlertsModal && isAdminSession && (
            <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden max-h-[92vh] flex flex-col">
                <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                      <Bell className="w-4 h-4 text-rose-400" />
                      <span>
                        Bandeja de Alertas de Cobradores de Ruta ({routeCollectorAlerts.length})
                      </span>
                    </h3>
                    <p className="text-xs text-slate-300">
                      Reportes de abonos cobrados, reprogramaciones y alertas enviadas por tus colaboradores.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdminAlertsModal(false)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-3 flex-1">
                  {routeCollectorAlerts.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      Aún no se han recibido alertas de los cobradores de ruta.
                    </div>
                  ) : (
                    <>
                      {unreadCollectorAlertsCount > 0 && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleMarkAllCollectorAlertsReviewed}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                          >
                            ✓ Marcar todas como revisadas ({unreadCollectorAlertsCount})
                          </button>
                        </div>
                      )}
                      {routeCollectorAlerts.map((al) => (
                        <div
                          key={al.id}
                          className={`p-3.5 rounded-xl border space-y-1.5 ${
                            al.status === 'unread'
                              ? 'bg-rose-50/70 border-rose-300'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-black text-slate-900 block">
                                {al.title}
                              </span>
                              <span className="text-[11px] font-bold text-slate-600">
                                Cliente: <strong>{al.customerName}</strong> ({al.saleNumber}) · Cobrador:{' '}
                                <strong className="text-amber-800">{al.collectorName}</strong>
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {al.dateFormatted}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700">{al.message}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {al.scheduledNextDate && (
                                <span className="text-[11px] font-bold text-amber-800">
                                  📅 Siguiente cobro: {al.scheduledNextDate}
                                </span>
                              )}
                              {typeof al.gpsLat === 'number' && typeof al.gpsLng === 'number' && (
                                <a
                                  href={`https://www.google.com/maps/dir/?api=1&destination=${al.gpsLat},${al.gpsLng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Ver Punto GPS en Google Maps</span>
                                </a>
                              )}
                            </div>
                            {al.status === 'unread' ? (
                              <button
                                type="button"
                                onClick={() => handleMarkCollectorAlertReviewed(al.id)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 hover:bg-rose-100 text-rose-800 font-bold text-[11px] cursor-pointer"
                              >
                                Marcar como revisada
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-emerald-700">
                                ✓ Revisada
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== MODAL 7: CREAR NUEVA DEUDA O INGRESAR CRÉDITO HISTÓRICO CON ABONOS PREVIOS ==================== */}
          {showCreateDebtModal && (
            <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden max-h-[92vh] flex flex-col">
                <div
                  className={`px-5 py-4 text-white flex items-center justify-between shrink-0 ${
                    newDebtMode === 'historical' ? 'bg-indigo-700' : 'bg-emerald-700'
                  }`}
                >
                  <div>
                    <h3 className="font-black text-sm sm:text-base">
                      {newDebtMode === 'historical'
                        ? 'Ingresar Crédito con Historial de Abonos Previos'
                        : 'Crear Nueva Deuda de Artículo para Cliente'}
                    </h3>
                    <p className="text-xs text-white/85">
                      {newDebtMode === 'historical'
                        ? 'Registra ventas al crédito anteriores a usar la app ya con sus abonos previos y saldo pendiente real.'
                        : 'Registra una cuenta por cobrar, programa su fecha estimada de cobro y asígnala a un Cobrador de Ruta.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateDebtModal(false)}
                    className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleCreateDirectCreditDebt}
                  className="p-5 overflow-y-auto space-y-4"
                >
                  {/* Mode Switcher: Nueva vs Histórica con Abonos Previos */}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setNewDebtMode('new');
                        setNewDebtDeductStock(true);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        newDebtMode === 'new'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      🆕 Cuenta Nueva
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewDebtMode('historical');
                        setNewDebtDeductStock(false);
                        if (!newDebtOriginalSaleDate) {
                          setNewDebtOriginalSaleDate(addDaysToIso(-30));
                        }
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        newDebtMode === 'historical'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      📜 Ya Tiene Abonos Previos (Antes de App)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nombre del Cliente *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej. María Fernanda López"
                        value={newDebtCustomerName}
                        onChange={(e) => setNewDebtCustomerName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Teléfono / WhatsApp
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. 9988-7766"
                        value={newDebtCustomerPhone}
                        onChange={(e) => setNewDebtCustomerPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  {newDebtMode === 'historical' && (
                    <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-indigo-950 mb-1">
                            Fecha Original de la Venta al Crédito *
                          </label>
                          <input
                            type="date"
                            required
                            value={newDebtOriginalSaleDate}
                            onChange={(e) => setNewDebtOriginalSaleDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-indigo-950 mb-1">
                            N° Boleta / Tarjeta Anterior (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ej. TARJ-045 o FAC-108"
                            value={newDebtCustomSaleNumber}
                            onChange={(e) => setNewDebtCustomSaleNumber(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 text-xs font-bold text-slate-900"
                          />
                        </div>
                      </div>
                      <div className="px-2.5 py-2 rounded-lg bg-white/90 border border-indigo-200 text-[11px] text-indigo-950 font-semibold">
                        🛡️ Los artículos de créditos ya existentes no suman ni restan unidades de tu Inventario actual (solo los créditos nuevos afectan tu inventario).
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Dirección / Ruta y Punto en el Mapa (Para el Cobrador)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowNewDebtMapPicker(true)}
                          className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-black text-[11px] flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>
                            {newDebtGpsCoords ? '🗺️ Ver / Mover Pin' : '🗺️ Marcar en Mapa'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isCapturingInlineGps}
                          onClick={() => handleCaptureInlineGpsForField('new_debt')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>
                            {isCapturingInlineGps ? 'Capturando...' : 'Mi GPS Aquí'}
                          </span>
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Ej. Col. Kennedy, bloque 4, casa 12..."
                      value={newDebtCustomerAddress}
                      onChange={(e) => setNewDebtCustomerAddress(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    {newDebtGpsCoords && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                        <p className="text-[11px] font-bold text-emerald-700 tabular-nums">
                          ✓ Punto marcado en mapa: {newDebtGpsCoords.lat.toFixed(6)},{' '}
                          {newDebtGpsCoords.lng.toFixed(6)}
                          {newDebtGpsCoords.accuracy ? ` (±${newDebtGpsCoords.accuracy}m)` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowNewDebtMapPicker(true)}
                          className="text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
                        >
                          Cambiar punto en el mapa
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-bold text-slate-700">
                          Buscar / Seleccionar Artículo del Inventario (Opcional)
                        </label>
                        {!newDebtProductId && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-black">
                            Artículo manual / no ingresado
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Buscar en todo el inventario por nombre, código o categoría..."
                        value={newDebtProductSearch}
                        onChange={(e) => setNewDebtProductSearch(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs"
                      />
                      <select
                        value={newDebtProductId}
                        onChange={(e) => {
                          const pid = e.target.value;
                          setNewDebtProductId(pid);
                          const prod = inventory.find((p) => p.id === pid);
                          if (prod) {
                            setNewDebtCustomItemName(prod.name);
                            setNewDebtCustomCode(prod.code);
                            setNewDebtCustomCategory(prod.category || 'General');
                            if (newDebtMode === 'new') {
                              setNewDebtDeductStock(true);
                            }
                            setNewDebtTotalAmount(
                              String(
                                prod.creditPrice && prod.creditPrice > 0
                                  ? prod.creditPrice
                                  : prod.price
                              )
                            );
                            setNewDebtCustomCost(String(Number(prod.cost) || 0));
                            setNewDebtAlsoCreateInInventory(false);
                            if (
                              (prod.creditPrice && prod.creditPrice > 0) ||
                              prod.price > 0
                            ) {
                              setNewDebtDeferPricing(false);
                            }
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                      >
                        <option value="">
                          -- Artículo NO ingresado en inventario (Crear abajo) --
                        </option>
                        {filteredInventoryForDebt.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.code}) — Contado: L. {p.price.toFixed(2)}
                            {p.creditPrice ? ` / Crédito: L. ${p.creditPrice.toFixed(2)}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nombre / Descripción del Artículo *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej. Televisor Smart 50 pulg / Refrigeradora..."
                        value={newDebtCustomItemName}
                        onChange={(e) => setNewDebtCustomItemName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {newDebtMode === 'new' && !newDebtProductId && onSaveProduct && isAdminSession && (
                      <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                        <label className="flex items-start gap-2 cursor-pointer text-[11px] font-bold text-indigo-950">
                          <input
                            type="checkbox"
                            checked={newDebtAlsoCreateInInventory}
                            onChange={(e) => setNewDebtAlsoCreateInInventory(e.target.checked)}
                            className="mt-0.5 rounded border-indigo-300 text-indigo-600"
                          />
                          <span>
                            También guardar este artículo nuevo en mi Inventario (con stock 0; sus precios se pueden editar después)
                          </span>
                        </label>
                        {newDebtAlsoCreateInInventory && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                Código del Artículo (Opcional)
                              </label>
                              <input
                                type="text"
                                placeholder="Se genera automático si queda vacío"
                                value={newDebtCustomCode}
                                onChange={(e) => setNewDebtCustomCode(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                Categoría
                              </label>
                              <input
                                type="text"
                                placeholder="General"
                                value={newDebtCustomCategory}
                                onChange={(e) => setNewDebtCustomCategory(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {newDebtMode === 'new' && newDebtProductId && (
                      <label className="flex items-start gap-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer text-[11px] font-bold text-emerald-950">
                        <input
                          type="checkbox"
                          checked={newDebtDeductStock}
                          onChange={(e) => setNewDebtDeductStock(e.target.checked)}
                          className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                        />
                        <span>
                          Descontar 1 unidad de este artículo del Inventario actual (Crédito Nuevo)
                        </span>
                      </label>
                    )}

                    {isAdminSession && (
                      <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDebtDeferPricing}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setNewDebtDeferPricing(checked);
                            if (checked) {
                              setNewDebtTotalAmount('');
                            }
                          }}
                          className="mt-0.5 rounded border-amber-400 text-amber-600"
                        />
                        <span className="text-[11px] text-amber-950 font-bold leading-snug">
                          Definir Precio Costo y Precio de Venta al Crédito después (solo crear el artículo ahora y editar precios luego)
                        </span>
                      </label>
                    )}

                    <div
                      className={`grid grid-cols-1 ${
                        newDebtMode === 'new' ? 'sm:grid-cols-2 md:grid-cols-4' : 'sm:grid-cols-3'
                      } gap-3`}
                    >
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Precio de Venta al Crédito (L.){' '}
                          {newDebtDeferPricing ? '(Después)' : '*'}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={newDebtDeferPricing ? '0' : '1'}
                          required={!newDebtDeferPricing}
                          placeholder={newDebtDeferPricing ? 'Por definir luego' : '0.00'}
                          value={newDebtTotalAmount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewDebtTotalAmount(val);
                            if ((parseFloat(val) || 0) > 0) {
                              setNewDebtDeferPricing(false);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-amber-400 text-sm font-black text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Precio Costo (L., opcional)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={newDebtDeferPricing ? 'Por definir luego' : '0.00'}
                          value={newDebtCustomCost}
                          onChange={(e) => setNewDebtCustomCost(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-900"
                        />
                      </div>

                      {newDebtMode === 'new' && (
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Prima / Abono Inicial (L.)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={newDebtInitialAbono}
                            onChange={(e) => setNewDebtInitialAbono(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-900"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cuota por Cobro (L.)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Ej. 500.00"
                          value={newDebtInstallmentAmount}
                          onChange={(e) => setNewDebtInstallmentAmount(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-900"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ==================== HISTORIAL DE ABONOS PREVIOS (SOLO EN MODO HISTÓRICO) ==================== */}
                  {newDebtMode === 'historical' && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-300 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-black text-amber-950 block">
                            📜 Historial de Abonos Anteriores a la App
                          </span>
                          <span className="text-[11px] text-amber-800">
                            Ingresa los abonos que el cliente ya realizó antes de pasar su cuenta al sistema.
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Prima / Enganche Inicial (L., si dio aparte)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={newDebtInitialAbono}
                            onChange={(e) => setNewDebtInitialAbono(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            ¿Cómo deseas ingresar los abonos previos?
                          </label>
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-amber-200">
                            <button
                              type="button"
                              onClick={() => setNewDebtHistoricalAbonosMode('detailed')}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer ${
                                newDebtHistoricalAbonosMode === 'detailed'
                                  ? 'bg-amber-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Abono por abono
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewDebtHistoricalAbonosMode('summary')}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer ${
                                newDebtHistoricalAbonosMode === 'summary'
                                  ? 'bg-amber-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Total acumulado
                            </button>
                          </div>
                        </div>
                      </div>

                      {newDebtHistoricalAbonosMode === 'detailed' ? (
                        <div className="space-y-2">
                          {newDebtHistoricalAbonos.map((row, idx) => (
                            <div
                              key={row.id}
                              className="p-2.5 rounded-xl bg-white border border-amber-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                            >
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                  Fecha Abono #{idx + 1}
                                </label>
                                <input
                                  type="date"
                                  value={row.date}
                                  onChange={(e) =>
                                    setNewDebtHistoricalAbonos((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, date: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                  Monto (L.) *
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0.00"
                                  value={row.amount}
                                  onChange={(e) =>
                                    setNewDebtHistoricalAbonos((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, amount: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-amber-300 text-xs font-black text-slate-900 tabular-nums"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                  Método
                                </label>
                                <select
                                  value={row.paymentMethod}
                                  onChange={(e) =>
                                    setNewDebtHistoricalAbonos((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? {
                                              ...r,
                                              paymentMethod: e.target.value as
                                                | 'cash'
                                                | 'transfer'
                                                | 'card',
                                            }
                                          : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                                >
                                  <option value="cash">Efectivo</option>
                                  <option value="transfer">Transf.</option>
                                  <option value="card">Tarjeta</option>
                                </select>
                              </div>
                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                  Nota (Opcional)
                                </label>
                                <input
                                  type="text"
                                  placeholder="Ej. Cuota #1"
                                  value={row.notes}
                                  onChange={(e) =>
                                    setNewDebtHistoricalAbonos((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, notes: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-1 flex justify-end">
                                <button
                                  type="button"
                                  disabled={newDebtHistoricalAbonos.length <= 1}
                                  onClick={() =>
                                    setNewDebtHistoricalAbonos((prev) =>
                                      prev.length > 1 ? prev.filter((r) => r.id !== row.id) : prev
                                    )
                                  }
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                                  title="Quitar abono"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() =>
                              setNewDebtHistoricalAbonos((prev) => [
                                ...prev,
                                {
                                  id: `hist_${Date.now()}_${prev.length}`,
                                  date: addDaysToIso(-7),
                                  amount: '',
                                  paymentMethod: 'cash',
                                  notes: '',
                                },
                              ])
                            }
                            className="w-full py-2 rounded-xl border border-dashed border-amber-400 bg-white hover:bg-amber-50 text-amber-900 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar otro abono previo al historial</span>
                          </button>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-white border border-amber-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Total Ya Abonado Antes (L.) *
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={newDebtHistoricalSummaryTotal}
                              onChange={(e) => setNewDebtHistoricalSummaryTotal(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-lg border border-amber-300 text-xs font-black text-slate-900 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Fecha Último Abono
                            </label>
                            <input
                              type="date"
                              value={newDebtHistoricalSummaryDate}
                              onChange={(e) => setNewDebtHistoricalSummaryDate(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Detalle / Nota
                            </label>
                            <input
                              type="text"
                              placeholder="Ej. 5 abonos previos en libreta"
                              value={newDebtHistoricalSummaryNotes}
                              onChange={(e) => setNewDebtHistoricalSummaryNotes(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                            />
                          </div>
                        </div>
                      )}

                      {/* Live Summary Box */}
                      <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs space-y-1 tabular-nums">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Precio de Venta al Crédito:</span>
                          <span className="font-bold text-slate-900">
                            {newDebtDeferPricing && createDebtLiveBreakdown.totalAmt <= 0
                              ? 'Por definir después'
                              : `L. ${createDebtLiveBreakdown.totalAmt.toFixed(2)}`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-emerald-700">
                          <span>
                            (-) Prima + Abonos Previos ({createDebtLiveBreakdown.totalRecordsCount} reg.):
                          </span>
                          <span className="font-bold">
                            - L. {createDebtLiveBreakdown.totalPaidSoFar.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 text-sm font-black">
                          <span className="text-slate-900">(=) Saldo Pendiente Actual por Cobrar:</span>
                          <span
                            className={
                              newDebtDeferPricing && createDebtLiveBreakdown.totalAmt <= 0
                                ? 'text-amber-700'
                                : createDebtLiveBreakdown.balanceDue > 0.01
                                ? 'text-amber-700'
                                : 'text-rose-600'
                            }
                          >
                            {newDebtDeferPricing && createDebtLiveBreakdown.totalAmt <= 0
                              ? 'Por definir después'
                              : `L. ${createDebtLiveBreakdown.balanceDue.toFixed(2)}`}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 pt-1">
                          Estos abonos previos quedarán en el historial y Estado de Cuenta PDF del cliente, sin alterar tu Arqueo de Caja de hoy.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Frecuencia de Cobro
                      </label>
                      <select
                        value={newDebtFrequency}
                        onChange={(e) => {
                          const f = e.target.value as 'daily' | 'weekly' | 'biweekly' | 'monthly';
                          setNewDebtFrequency(f);
                          setNewDebtNextPaymentDate(calculateNextDateByFrequency(f));
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
                      >
                        <option value="daily">Diario (+1d)</option>
                        <option value="weekly">Semanal (+7d)</option>
                        <option value="biweekly">Quincenal (+15d)</option>
                        <option value="monthly">Mensual (+30d)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {newDebtMode === 'historical' ? 'Fecha Próximo Cobro' : 'Fecha 1er Cobro'}
                      </label>
                      <input
                        type="date"
                        value={newDebtNextPaymentDate}
                        onChange={(e) => setNewDebtNextPaymentDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Asignar Cobrador de Ruta
                      </label>
                      <select
                        value={newDebtCollectorUsername}
                        onChange={(e) => setNewDebtCollectorUsername(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/50 text-xs font-bold text-slate-900"
                      >
                        <option value="">-- Todos / Sin asignar --</option>
                        {collaboratorUsers.map((col) => (
                          <option key={col.id} value={col.username}>
                            🛵 {col.name} (@{col.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Notas Adicionales de la Cuenta (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Referencias, fiador, acuerdo de pago..."
                      value={newDebtNotes}
                      onChange={(e) => setNewDebtNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateDebtModal(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isCreatingDebt}
                      className={`px-5 py-2.5 rounded-xl text-white font-black text-xs cursor-pointer shadow-md ${
                        newDebtMode === 'historical'
                          ? 'bg-indigo-600 hover:bg-indigo-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {isCreatingDebt
                        ? 'Guardando...'
                        : newDebtMode === 'historical'
                        ? 'Guardar Crédito con Abonos Previos'
                        : 'Crear Cuenta por Cobrar'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ==================== MODAL 8A: MAPA GENERAL DE CLIENTES EN CUENTAS POR COBRAR ==================== */}
          {showAllCustomersMapModal && (
            <CreditCustomersMapPanel
              accounts={creditMapAccounts}
              variant="modal"
              onClose={() => setShowAllCustomersMapModal(false)}
              onEditCustomerPin={(sale) => setSelectedSaleForGpsModal(sale)}
              onRegisterAbone={(sale) => {
                setShowAllCustomersMapModal(false);
                openAboneModalForSale(sale);
              }}
              onOpenAccountControl={(sale) => {
                setShowAllCustomersMapModal(false);
                openControlModalForSale(sale);
              }}
            />
          )}

          {/* ==================== MODAL 8B: MARCAR PUNTO EN EL MAPA PARA CUENTA EXISTENTE ==================== */}
          {selectedSaleForGpsModal && (
            <CustomerGpsLocationModal
              sale={selectedSaleForGpsModal}
              controlMeta={creditAccountControls[selectedSaleForGpsModal.id]}
              currentUserName={currentUserName}
              onClose={() => setSelectedSaleForGpsModal(null)}
              onSaveGpsAddress={async (payload) => {
                await handleSaveCustomerGpsAddress(selectedSaleForGpsModal, payload);
                if (selectedSaleForControl?.id === selectedSaleForGpsModal.id) {
                  setCtrlCustomerAddressOrRoute(payload.addressOrRoute);
                }
              }}
              showToast={showToast}
            />
          )}

          {/* ==================== MODAL 8C: MARCAR PUNTO EN EL MAPA PARA NUEVA DEUDA ==================== */}
          {showNewDebtMapPicker && (
            <CustomerGpsLocationModal
              sale={null}
              customerNameOverride={newDebtCustomerName || 'Nuevo Cliente'}
              subtitleOverride="Nueva Cuenta por Cobrar — Selecciona la casa o negocio en el mapa"
              initialCoords={newDebtGpsCoords}
              initialAddress={newDebtCustomerAddress}
              currentUserName={currentUserName}
              onClose={() => setShowNewDebtMapPicker(false)}
              onSaveGpsAddress={(payload) => {
                setNewDebtCustomerAddress(payload.addressOrRoute);
                setNewDebtGpsCoords({
                  lat: payload.lat,
                  lng: payload.lng,
                  accuracy: payload.accuracy,
                  formattedAddress: payload.formattedAddress,
                  plusCode: payload.plusCode,
                });
                showToast(
                  `📍 Punto marcado en el mapa (${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)})`,
                  'success'
                );
              }}
              showToast={showToast}
            />
          )}

          {/* Multi-Printer & PDF Modal for Individual Customer Credit Statement */}
          {creditSaleForPrintModal && (
            <PrintFormatModal
              isOpen={Boolean(creditSaleForPrintModal)}
              onClose={() => setCreditSaleForPrintModal(null)}
              title={`Estado de Cuenta — ${creditSaleForPrintModal.customerName || 'Cliente'}`}
              subtitle={`Factura ${creditSaleForPrintModal.saleNumber}`}
              storeSettings={storeSettings}
              buildHtml={(fmt) =>
                buildCreditStatementHtml(creditSaleForPrintModal, storeSettings, fmt)
              }
              onDownloadPdf={() =>
                downloadCreditStatementPdf(creditSaleForPrintModal, storeSettings)
              }
              showToast={showToast}
            />
          )}

          {/* Multi-Printer, PDF & WhatsApp Modal for Factura de Cancelado (Paid-in-Full Credit) */}
          {cancelledInvoiceSaleForModal && (
            <PrintFormatModal
              isOpen={Boolean(cancelledInvoiceSaleForModal)}
              onClose={() => setCancelledInvoiceSaleForModal(null)}
              title={`Factura de Cancelado — ${cancelledInvoiceSaleForModal.customerName || 'Cliente'}`}
              subtitle={`Factura ${cancelledInvoiceSaleForModal.saleNumber} · Liquidado ${getCreditCancellationDateLabel(cancelledInvoiceSaleForModal)}`}
              storeSettings={storeSettings}
              buildHtml={(fmt) =>
                buildCreditCancelledInvoiceHtml(cancelledInvoiceSaleForModal, storeSettings, fmt)
              }
              onDownloadPdf={() =>
                downloadCreditCancelledInvoicePdf(cancelledInvoiceSaleForModal, storeSettings)
              }
              onSendWhatsApp={() =>
                handleSendCancelledInvoiceWhatsApp(cancelledInvoiceSaleForModal)
              }
              whatsAppLabel="WhatsApp"
              showToast={showToast}
            />
          )}

          {/* Multi-Printer & PDF Modal for Credit Portfolio Report */}
          <PrintFormatModal
            isOpen={showCreditPortfolioPrintModal}
            onClose={() => setShowCreditPortfolioPrintModal(false)}
            title="Reporte General de Cartera de Cuentas por Cobrar"
            subtitle={`${filteredCreditSales.length} cuentas filtradas`}
            storeSettings={storeSettings}
            defaultFormat="letter"
            buildHtml={(fmt) =>
              buildCreditPortfolioReportHtml(filteredCreditSales, storeSettings, fmt)
            }
            onDownloadPdf={() =>
              downloadCreditPortfolioReportPdf(filteredCreditSales, storeSettings)
            }
            showToast={showToast}
          />

          {/* Modal for Credit Lease Contract with Retention of Title (Contrato de Arrendamiento con Reserva de Dominio) */}
          {selectedSaleForContract && isStoreCreditContractEnabled(storeSettings) && (
            <CreditContractModal
              sale={
                creditAccountControls[selectedSaleForContract.id]?.creditContract
                  ? {
                      ...selectedSaleForContract,
                      creditContract:
                        creditAccountControls[selectedSaleForContract.id].creditContract,
                    }
                  : selectedSaleForContract
              }
              storeSettings={storeSettings}
              controlMeta={creditAccountControls[selectedSaleForContract.id]}
              inventory={inventory}
              onClose={() => setSelectedSaleForContract(null)}
              onSaveContract={async (updatedContract: CreditContractData) => {
                const existingMeta: CreditAccountControlMeta =
                  creditAccountControls[selectedSaleForContract.id] || {
                    saleId: selectedSaleForContract.id,
                  };
                const nextMeta: CreditAccountControlMeta = {
                  ...existingMeta,
                  saleId: selectedSaleForContract.id,
                  installmentAmount: updatedContract.installmentValue,
                  numberOfInstallments: updatedContract.numberOfInstallments,
                  nextPaymentDate:
                    updatedContract.firstPaymentDate || existingMeta.nextPaymentDate,
                  creditContract: updatedContract,
                };
                await onSavePOSFinanceData({
                  ...posFinanceData,
                  creditAccountControls: {
                    ...creditAccountControls,
                    [selectedSaleForContract.id]: nextMeta,
                  },
                  updatedAt: Date.now(),
                });
                setSelectedSaleForContract((prev) =>
                  prev ? { ...prev, creditContract: updatedContract } : null
                );
                showToast('Contrato de Crédito actualizado y guardado en la cuenta.', 'success');
              }}
            />
          )}
          {/* ==================== MODAL 9: CONFIRMAR ELIMINACIÓN DE CUENTA CON CONTRASEÑA DE LOGIN ==================== */}
          {selectedSaleForDelete && (
            <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-[160]">
              <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col border border-rose-200">
                <div className="px-4 sm:px-5 py-4 bg-rose-700 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <Trash2 className="w-5 h-5 shrink-0" />
                    <div>
                      <h3 className="font-black text-sm sm:text-base">
                        Eliminar Cuenta por Cobrar
                      </h3>
                      <p className="text-xs text-rose-100">
                        Requiere contraseña de inicio de sesión
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDeletingAccount) {
                        setSelectedSaleForDelete(null);
                        setDeleteAdminPassword('');
                        setDeleteAuthError('');
                      }
                    }}
                    className="p-2 rounded-lg hover:bg-white/15 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label="Cerrar"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleConfirmDeleteCreditAccount}
                  className="p-4 sm:p-5 overflow-y-auto space-y-4"
                >
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs">
                    <p className="font-black text-rose-950">
                      ¿Seguro que deseas eliminar permanentemente esta cuenta?
                    </p>
                    <div className="text-slate-700 space-y-0.5 tabular-nums">
                      <p>
                        <strong>Cliente:</strong>{' '}
                        {selectedSaleForDelete.customerName || 'Cliente'}
                      </p>
                      <p>
                        <strong>Factura / Cuenta:</strong> {selectedSaleForDelete.saleNumber}
                      </p>
                      <p>
                        <strong>Total:</strong> L.{' '}
                        {(Number(selectedSaleForDelete.total) || 0).toFixed(2)} ·{' '}
                        <strong>Abonado:</strong> L.{' '}
                        {(Number(selectedSaleForDelete.amountPaid) || 0).toFixed(2)}
                      </p>
                    </div>
                    <p className="text-[11px] font-semibold text-rose-800 pt-1">
                      Se eliminará la cuenta y su historial de abonos.{' '}
                      {selectedSaleForDelete.isHistoricalPreApp ||
                      selectedSaleForDelete.skipInventoryDeduction
                        ? 'Como es un crédito ya existente, no sumará ni restará unidades del Inventario actual.'
                        : 'Si la venta descontó inventario al crearse, sus unidades volverán al stock actual.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Contraseña de Administrador (Login) *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showDeletePassword ? 'text' : 'password'}
                        required
                        autoFocus
                        autoComplete="off"
                        placeholder="Ingresa tu contraseña de inicio de sesión"
                        value={deleteAdminPassword}
                        onChange={(e) => {
                          setDeleteAdminPassword(e.target.value);
                          if (deleteAuthError) setDeleteAuthError('');
                        }}
                        className="w-full pl-9 pr-11 py-2.5 min-h-[44px] rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm font-bold text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDeletePassword((v) => !v)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        aria-label={showDeletePassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      >
                        {showDeletePassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {deleteAuthError && (
                      <p className="mt-1.5 text-xs font-bold text-rose-600 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{deleteAuthError}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={() => {
                        setSelectedSaleForDelete(null);
                        setDeleteAdminPassword('');
                        setDeleteAuthError('');
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isDeletingAccount}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-black text-xs cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>
                        {isDeletingAccount ? 'Verificando...' : 'Confirmar y Eliminar'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== RENDER MODE 3: OPERATING EXPENSES & NET PROFIT ====================
  return (
    <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-32">
      <div className="w-full max-w-[1640px] mx-auto space-y-5">
      {/* Period Selector + Formula Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Estado de Resultados y Ganancia Neta Real
            </h2>
            <p className="text-xs text-slate-500">
              Fórmula financiera: <strong>Utilidad Bruta de Ventas − Gastos Operativos = Ganancia Neta Libre</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              {(
                [
                  { id: 'today', label: 'Hoy' },
                  { id: 'week', label: '7 Días' },
                  { id: 'month', label: 'Este Mes' },
                  { id: 'all', label: 'Todo' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExpPeriodFilter(p.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-all ${
                    expPeriodFilter === p.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowIncomeStatementPrintModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Imprimir o descargar en PDF el Estado de Resultados y Gastos"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" />
              <span>Imprimir / PDF Estado de Resultados</span>
            </button>
          </div>
        </div>

        {/* Visual Equation Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <span className="text-[11px] font-bold uppercase text-slate-500 block">
              1. Utilidad Bruta de Ventas ({financialStatement.salesCount} ventas)
            </span>
            <span className="text-xl sm:text-2xl font-black text-slate-900 mt-1 block">
              L. {financialStatement.grossProfit.toFixed(2)}
            </span>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              Ventas Netas: L. {financialStatement.grossSalesRevenue.toFixed(2)} − Costo Mercadería: L.{' '}
              {financialStatement.totalCostOfGoods.toFixed(2)}
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200">
            <span className="text-[11px] font-bold uppercase text-rose-700 block">
              2. (−) Gastos Operativos del Local ({financialStatement.filteredExpenses.length})
            </span>
            <span className="text-xl sm:text-2xl font-black text-rose-600 mt-1 block">
              − L. {financialStatement.totalOperatingExpenses.toFixed(2)}
            </span>
            <span className="text-[11px] text-rose-600/80 block mt-0.5">
              Alquiler, energía, personal, bolsas, transporte, etc.
            </span>
          </div>

          <div
            className={`p-4 rounded-2xl border ${
              financialStatement.netFreeProfit >= 0
                ? 'bg-emerald-50 border-emerald-300'
                : 'bg-rose-100 border-rose-300'
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase text-emerald-900 block">
              3. (=) GANANCIA NETA LIBRE REAL
            </span>
            <span
              className={`text-xl sm:text-2xl font-black mt-1 block ${
                financialStatement.netFreeProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {financialStatement.netFreeProfit >= 0 ? '+ ' : '− '}L.{' '}
              {Math.abs(financialStatement.netFreeProfit).toFixed(2)}
            </span>
            <span className="text-[11px] text-slate-600 font-semibold block mt-0.5">
              Rentabilidad Neta Libre: {financialStatement.netMarginPct.toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Expense Registration Form + Expense Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Add Operating Expense Form */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4 h-fit">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <Plus className="w-4 h-4 text-rose-600" />
              <span>Registrar Gasto Operativo</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Registra alquiler, energía, planilla, bolsas o transporte para conocer tu ganancia real.
            </p>
          </div>

          <form onSubmit={handleAddExpense} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Categoría del Gasto
              </label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Descripción / Concepto
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Pago de alquiler mes actual, Recibo ENEE..."
                value={expDescription}
                onChange={(e) => setExpDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Monto (L.)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-black"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Pagado con
              </label>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(['cash', 'transfer', 'card'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setExpPaymentMethod(m)}
                    className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                      expPaymentMethod === m
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {m === 'cash' ? 'Efectivo' : m === 'transfer' ? 'Transf.' : 'Tarjeta'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingExpense}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Guardar Gasto Operativo</span>
            </button>
          </form>
        </div>

        {/* Right: Expenses List */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-black text-slate-900 text-sm">
              Desglose de Gastos Registrados ({financialStatement.filteredExpenses.length})
            </h3>
            <span className="text-xs font-black text-rose-600">
              Total: L. {financialStatement.totalOperatingExpenses.toFixed(2)}
            </span>
          </div>

          {financialStatement.filteredExpenses.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">
              No hay gastos registrados en el período seleccionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Fecha</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">Descripción</th>
                    <th className="py-3 px-4">Método</th>
                    <th className="py-3 px-4 text-right">Monto</th>
                    <th className="py-3 px-4 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {financialStatement.filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600">{exp.date}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10px]">
                          {exp.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{exp.description}</td>
                      <td className="py-3 px-4 capitalize text-slate-500">
                        {exp.paymentMethod === 'cash'
                          ? 'Efectivo'
                          : exp.paymentMethod === 'transfer'
                          ? 'Transferencia'
                          : 'Tarjeta'}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-rose-600">
                        L. {exp.amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                          title="Eliminar gasto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Printer & PDF Modal for Income Statement & Expenses */}
      <PrintFormatModal
        isOpen={showIncomeStatementPrintModal}
        onClose={() => setShowIncomeStatementPrintModal(false)}
        title="Estado de Resultados y Gastos Operativos"
        subtitle={
          expPeriodFilter === 'today'
            ? 'Período: Hoy'
            : expPeriodFilter === 'week'
            ? 'Período: Últimos 7 Días'
            : expPeriodFilter === 'month'
            ? 'Período: Este Mes'
            : 'Período: Histórico Completo'
        }
        storeSettings={storeSettings}
        defaultFormat="letter"
        buildHtml={(fmt) =>
          buildIncomeStatementHtml(
            {
              periodLabel:
                expPeriodFilter === 'today'
                  ? 'Hoy'
                  : expPeriodFilter === 'week'
                  ? 'Últimos 7 Días'
                  : expPeriodFilter === 'month'
                  ? 'Este Mes'
                  : 'Histórico Completo',
              grossSalesRevenue: financialStatement.grossSalesRevenue,
              totalCostOfGoods: financialStatement.totalCostOfGoods,
              grossProfit: financialStatement.grossProfit,
              totalOperatingExpenses: financialStatement.totalOperatingExpenses,
              netFreeProfit: financialStatement.netFreeProfit,
              netMarginPct: financialStatement.netMarginPct,
              salesCount: financialStatement.salesCount,
              expenses: financialStatement.filteredExpenses,
            },
            storeSettings,
            fmt
          )
        }
        onDownloadPdf={() =>
          downloadIncomeStatementPdf(
            {
              periodLabel:
                expPeriodFilter === 'today'
                  ? 'Hoy'
                  : expPeriodFilter === 'week'
                  ? 'Últimos 7 Días'
                  : expPeriodFilter === 'month'
                  ? 'Este Mes'
                  : 'Histórico Completo',
              grossSalesRevenue: financialStatement.grossSalesRevenue,
              totalCostOfGoods: financialStatement.totalCostOfGoods,
              grossProfit: financialStatement.grossProfit,
              totalOperatingExpenses: financialStatement.totalOperatingExpenses,
              netFreeProfit: financialStatement.netFreeProfit,
              netMarginPct: financialStatement.netMarginPct,
              salesCount: financialStatement.salesCount,
              expenses: financialStatement.filteredExpenses,
            },
            storeSettings
          )
        }
        showToast={showToast}
      />
      </div>
    </div>
  );
};
