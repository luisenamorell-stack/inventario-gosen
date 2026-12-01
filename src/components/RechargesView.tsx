import React, { useState, useMemo } from 'react';
import {
  RechargesStoreData,
  RechargeCarrier,
  RechargeSaleType,
  RechargePaymentMethod,
  RechargeExpenseCategory,
  RechargeSaleRecord,
  RechargeBalanceLoad,
  RechargeExpenseRecord,
  StoreSettings,
  UserSession,
} from '../types';
import {
  Smartphone,
  Plus,
  MinusCircle,
  Settings2,
  Printer,
  Search,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  TrendingUp,
  ArrowDownCircle,
  Receipt,
  CreditCard,
  Banknote,
  Building2,
  X,
  RefreshCw,
} from 'lucide-react';
import { printHtmlDocument } from '../utils/printPdfService';

export interface RechargesViewProps {
  rechargesData: RechargesStoreData;
  storeSettings: StoreSettings;
  userSession?: UserSession | null;
  onSaveRechargesData: (nextData: RechargesStoreData) => Promise<RechargesStoreData>;
  onRecordActivity?: (action: string, details?: string) => void;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

type PeriodFilter = 'today' | '7days' | 'month' | 'all';
type HistoryTab = 'sales' | 'loads' | 'expenses' | 'credits';

const QUICK_AMOUNTS = [15, 25, 35, 50, 75, 100, 150, 200];

const QUICK_PACKAGES: Record<RechargeCarrier, { label: string; amount: number }[]> = {
  tigo: [
    { label: 'Super Recarga L.25', amount: 25 },
    { label: 'Super Recarga L.50', amount: 50 },
    { label: 'Super Recarga L.100', amount: 100 },
    { label: 'Super Recarga L.150', amount: 150 },
    { label: 'Paquete Internet L.35', amount: 35 },
  ],
  claro: [
    { label: 'SuperPack L.25', amount: 25 },
    { label: 'SuperPack L.50', amount: 50 },
    { label: 'SuperPack L.100', amount: 100 },
    { label: 'SuperPack L.150', amount: 150 },
    { label: 'Paquete Datos L.35', amount: 35 },
  ],
};

const EXPENSE_CATEGORY_LABELS: Record<RechargeExpenseCategory, string> = {
  alquiler: 'Alquiler',
  internet: 'Internet / Datos',
  energia: 'Energía Eléctrica',
  comision_bancaria: 'Comisión Bancaria',
  transporte: 'Transporte',
  salarios: 'Salarios / Comisiones',
  otros: 'Otros Gastos',
};

function formatLempira(val: number): string {
  const num = Number(val) || 0;
  return `L. ${num.toLocaleString('es-HN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getLocalDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateTimeShort(ts: number): string {
  try {
    return new Date(ts).toLocaleString('es-HN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function isWithinPeriod(ts: number, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (period === 'today') {
    return ts >= startOfToday;
  }
  if (period === '7days') {
    return ts >= startOfToday - 6 * 24 * 60 * 60 * 1000;
  }
  if (period === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return ts >= startOfMonth;
  }
  return true;
}

function getPeriodLabel(period: PeriodFilter): string {
  switch (period) {
    case 'today':
      return 'Hoy';
    case '7days':
      return 'Últimos 7 días';
    case 'month':
      return 'Este Mes';
    case 'all':
      return 'Histórico Completo';
  }
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const RechargesView: React.FC<RechargesViewProps> = ({
  rechargesData,
  storeSettings,
  userSession,
  onSaveRechargesData,
  onRecordActivity,
  showToast,
}) => {
  // Period & Filters
  const [period, setPeriod] = useState<PeriodFilter>('today');
  const [activeHistoryTab, setActiveHistoryTab] = useState<HistoryTab>('sales');
  const [carrierFilter, setCarrierFilter] = useState<'all' | RechargeCarrier>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Sale Form State
  const [saleCarrier, setSaleCarrier] = useState<RechargeCarrier>('tigo');
  const [saleType, setSaleType] = useState<RechargeSaleType>('recarga');
  const [packageName, setPackageName] = useState('');
  const [saleAmountInput, setSaleAmountInput] = useState('50');
  const [extraFeeInput, setExtraFeeInput] = useState('0');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<RechargePaymentMethod>('cash');
  const [saleNotes, setSaleNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Modals State
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [loadCarrier, setLoadCarrier] = useState<RechargeCarrier>('tigo');
  const [loadBalanceReceived, setLoadBalanceReceived] = useState('1000');
  const [loadCostPaid, setLoadCostPaid] = useState('950');
  const [loadUpdateCommission, setLoadUpdateCommission] = useState(true);
  const [loadProvider, setLoadProvider] = useState('');
  const [loadReference, setLoadReference] = useState('');
  const [loadNotes, setLoadNotes] = useState('');

  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expCarrier, setExpCarrier] = useState<RechargeCarrier | 'general'>('general');
  const [expCategory, setExpCategory] = useState<RechargeExpenseCategory>('otros');
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [cfgRealBalanceTigo, setCfgRealBalanceTigo] = useState('');
  const [cfgRealBalanceClaro, setCfgRealBalanceClaro] = useState('');
  const [cfgCommTigo, setCfgCommTigo] = useState('');
  const [cfgCommClaro, setCfgCommClaro] = useState('');
  const [cfgLowTigo, setCfgLowTigo] = useState('');
  const [cfgLowClaro, setCfgLowClaro] = useState('');

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'sale' | 'load' | 'expense';
    id: string;
    label: string;
  } | null>(null);

  const actorName = userSession?.userName || 'Administrador';

  // ==================== REAL-TIME BALANCE CALCULATIONS (ALL-TIME) ====================
  const balances = useMemo(() => {
    const loadsTigo = rechargesData.balanceLoads
      .filter((l) => l.carrier === 'tigo')
      .reduce((sum, l) => sum + (Number(l.balanceReceived) || 0), 0);
    const loadsClaro = rechargesData.balanceLoads
      .filter((l) => l.carrier === 'claro')
      .reduce((sum, l) => sum + (Number(l.balanceReceived) || 0), 0);

    const soldTigo = rechargesData.sales
      .filter((s) => s.carrier === 'tigo')
      .reduce((sum, s) => sum + (Number(s.balanceDeducted) || 0), 0);
    const soldClaro = rechargesData.sales
      .filter((s) => s.carrier === 'claro')
      .reduce((sum, s) => sum + (Number(s.balanceDeducted) || 0), 0);

    const tigo = Number((rechargesData.initialBalanceTigo + loadsTigo - soldTigo).toFixed(2));
    const claro = Number((rechargesData.initialBalanceClaro + loadsClaro - soldClaro).toFixed(2));

    return {
      tigo,
      claro,
      total: Number((tigo + claro).toFixed(2)),
      loadsTigo,
      loadsClaro,
      soldTigo,
      soldClaro,
    };
  }, [rechargesData]);

  // ==================== PERIOD FINANCIAL METRICS ====================
  const periodMetrics = useMemo(() => {
    const periodSales = rechargesData.sales.filter((s) => isWithinPeriod(s.timestamp, period));
    const periodLoads = rechargesData.balanceLoads.filter((l) => isWithinPeriod(l.timestamp, period));
    const periodExpenses = rechargesData.expenses.filter((e) => isWithinPeriod(e.timestamp, period));

    const tigoSales = periodSales.filter((s) => s.carrier === 'tigo');
    const claroSales = periodSales.filter((s) => s.carrier === 'claro');

    const totalSalesCharged = periodSales.reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);
    const totalBalanceSold = periodSales.reduce((s, r) => s + (Number(r.balanceDeducted) || 0), 0);
    const grossProfit = periodSales.reduce((s, r) => s + (Number(r.profitAmount) || 0), 0);

    const tigoSalesTotal = tigoSales.reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);
    const tigoProfit = tigoSales.reduce((s, r) => s + (Number(r.profitAmount) || 0), 0);

    const claroSalesTotal = claroSales.reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);
    const claroProfit = claroSales.reduce((s, r) => s + (Number(r.profitAmount) || 0), 0);

    const cashSales = periodSales
      .filter((s) => s.paymentMethod === 'cash')
      .reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);
    const transferSales = periodSales
      .filter((s) => s.paymentMethod === 'transfer')
      .reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);
    const creditSales = periodSales
      .filter((s) => s.paymentMethod === 'credit')
      .reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);

    const totalLoadsCost = periodLoads.reduce((s, l) => s + (Number(l.costPaid) || 0), 0);
    const totalLoadsBalance = periodLoads.reduce((s, l) => s + (Number(l.balanceReceived) || 0), 0);
    const totalLoadsBonus = periodLoads.reduce((s, l) => s + (Number(l.bonusAmount) || 0), 0);

    const totalExpenses = periodExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const netProfit = Number((grossProfit - totalExpenses).toFixed(2));

    const unpaidCredits = rechargesData.sales.filter((s) => s.paymentMethod === 'credit' && !s.isPaid);
    const unpaidCreditsTotal = unpaidCredits.reduce((s, r) => s + (Number(r.amountCharged) || 0), 0);

    return {
      periodSales,
      periodLoads,
      periodExpenses,
      totalSalesCharged,
      totalBalanceSold,
      grossProfit,
      tigoSalesTotal,
      tigoProfit,
      tigoCount: tigoSales.length,
      claroSalesTotal,
      claroProfit,
      claroCount: claroSales.length,
      cashSales,
      transferSales,
      creditSales,
      totalLoadsCost,
      totalLoadsBalance,
      totalLoadsBonus,
      totalExpenses,
      netProfit,
      unpaidCredits,
      unpaidCreditsTotal,
    };
  }, [rechargesData, period]);

  // ==================== QUICK SALE LIVE PREVIEW ====================
  const salePreview = useMemo(() => {
    const balanceDeducted = Math.max(0, Number(saleAmountInput) || 0);
    const extraFee = Math.max(0, Number(extraFeeInput) || 0);
    const amountCharged = Number((balanceDeducted + extraFee).toFixed(2));
    const commissionPct =
      saleCarrier === 'tigo'
        ? rechargesData.commissionPctTigo
        : rechargesData.commissionPctClaro;
    const commissionProfit = Number(((balanceDeducted * commissionPct) / 100).toFixed(2));
    const profitAmount = Number((commissionProfit + extraFee).toFixed(2));
    const currentCarrierBalance = saleCarrier === 'tigo' ? balances.tigo : balances.claro;
    const balanceAfter = Number((currentCarrierBalance - balanceDeducted).toFixed(2));

    return {
      balanceDeducted,
      extraFee,
      amountCharged,
      commissionPct,
      profitAmount,
      currentCarrierBalance,
      balanceAfter,
      insufficient: balanceDeducted > 0 && balanceAfter < 0,
    };
  }, [saleAmountInput, extraFeeInput, saleCarrier, rechargesData, balances]);

  // ==================== FILTERED HISTORY LISTS ====================
  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodMetrics.periodSales
      .filter((s) => (carrierFilter === 'all' ? true : s.carrier === carrierFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          (s.phoneNumber || '').toLowerCase().includes(q) ||
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.packageName || '').toLowerCase().includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          s.carrier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [periodMetrics.periodSales, carrierFilter, searchQuery]);

  const filteredLoads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodMetrics.periodLoads
      .filter((l) => (carrierFilter === 'all' ? true : l.carrier === carrierFilter))
      .filter((l) => {
        if (!q) return true;
        return (
          (l.providerName || '').toLowerCase().includes(q) ||
          (l.reference || '').toLowerCase().includes(q) ||
          (l.notes || '').toLowerCase().includes(q) ||
          l.carrier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [periodMetrics.periodLoads, carrierFilter, searchQuery]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodMetrics.periodExpenses
      .filter((e) => (carrierFilter === 'all' ? true : e.carrier === carrierFilter || e.carrier === 'general'))
      .filter((e) => {
        if (!q) return true;
        return (
          e.description.toLowerCase().includes(q) ||
          EXPENSE_CATEGORY_LABELS[e.category].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [periodMetrics.periodExpenses, carrierFilter, searchQuery]);

  const filteredCredits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodMetrics.unpaidCredits
      .filter((s) => (carrierFilter === 'all' ? true : s.carrier === carrierFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          (s.customerName || '').toLowerCase().includes(q) ||
          (s.phoneNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [periodMetrics.unpaidCredits, carrierFilter, searchQuery]);

  // ==================== HANDLERS ====================
  const handleRegisterSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const amount = Number(saleAmountInput);
    if (!amount || amount <= 0) {
      showToast('Ingresa un monto válido para la recarga.', 'warning');
      return;
    }

    if (paymentMethod === 'credit' && !customerName.trim()) {
      showToast('Ingresa el nombre del cliente para registrar una recarga fiada.', 'warning');
      return;
    }

    const now = Date.now();
    const newSale: RechargeSaleRecord = {
      id: `rech_sale_${now}_${Math.random().toString(36).slice(2, 7)}`,
      carrier: saleCarrier,
      type: saleType,
      packageName: saleType === 'paquete' ? packageName.trim() || `Paquete L.${amount}` : undefined,
      phoneNumber: phoneNumber.trim() || undefined,
      customerName: customerName.trim() || undefined,
      balanceDeducted: salePreview.balanceDeducted,
      extraFee: salePreview.extraFee,
      amountCharged: salePreview.amountCharged,
      commissionPct: salePreview.commissionPct,
      profitAmount: salePreview.profitAmount,
      paymentMethod,
      isPaid: paymentMethod !== 'credit',
      paidAt: paymentMethod !== 'credit' ? now : undefined,
      notes: saleNotes.trim() || undefined,
      recordedBy: actorName,
      timestamp: now,
      date: getLocalDateKey(now),
    };

    setIsSaving(true);
    try {
      await onSaveRechargesData({
        ...rechargesData,
        sales: [newSale, ...rechargesData.sales],
        updatedAt: now,
      });

      const carrierLabel = saleCarrier === 'tigo' ? 'Tigo' : 'Claro';
      onRecordActivity?.(
        `Venta recarga ${carrierLabel} (${formatLempira(newSale.amountCharged)})`,
        `${newSale.phoneNumber ? `Tel: ${newSale.phoneNumber} · ` : ''}Ganancia: ${formatLempira(newSale.profitAmount)}`
      );

      showToast(
        `Recarga ${carrierLabel} de ${formatLempira(newSale.amountCharged)} registrada (+${formatLempira(newSale.profitAmount)} ganancia).`,
        'success'
      );

      setPhoneNumber('');
      setCustomerName('');
      setSaleNotes('');
      setPackageName('');
      setExtraFeeInput('0');
      if (paymentMethod === 'credit') setPaymentMethod('cash');
    } catch {
      showToast('No se pudo guardar la venta de recarga. Intenta de nuevo.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const openLoadBalanceModal = (carrier: RechargeCarrier) => {
    setLoadCarrier(carrier);
    setLoadBalanceReceived('1000');
    const comm = carrier === 'tigo' ? rechargesData.commissionPctTigo : rechargesData.commissionPctClaro;
    const suggestedCost = Number((1000 * (1 - comm / 100)).toFixed(2));
    setLoadCostPaid(String(suggestedCost));
    setLoadUpdateCommission(true);
    setLoadProvider('');
    setLoadReference('');
    setLoadNotes('');
    setShowLoadModal(true);
  };

  const loadPreview = useMemo(() => {
    const received = Math.max(0, Number(loadBalanceReceived) || 0);
    const cost = Math.max(0, Number(loadCostPaid) || 0);
    const bonus = Number((received - cost).toFixed(2));
    const effectivePct = received > 0 ? Number(((bonus / received) * 100).toFixed(2)) : 0;
    return { received, cost, bonus, effectivePct };
  }, [loadBalanceReceived, loadCostPaid]);

  const handleSaveBalanceLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (loadPreview.received <= 0) {
      showToast('Ingresa el saldo electrónico recibido.', 'warning');
      return;
    }

    const now = Date.now();
    const newLoad: RechargeBalanceLoad = {
      id: `rech_load_${now}_${Math.random().toString(36).slice(2, 7)}`,
      carrier: loadCarrier,
      balanceReceived: loadPreview.received,
      costPaid: loadPreview.cost,
      bonusAmount: loadPreview.bonus,
      effectivePct: Math.max(0, loadPreview.effectivePct),
      providerName: loadProvider.trim() || undefined,
      reference: loadReference.trim() || undefined,
      notes: loadNotes.trim() || undefined,
      recordedBy: actorName,
      timestamp: now,
      date: getLocalDateKey(now),
    };

    const nextData: RechargesStoreData = {
      ...rechargesData,
      balanceLoads: [newLoad, ...rechargesData.balanceLoads],
      commissionPctTigo:
        loadCarrier === 'tigo' && loadUpdateCommission && loadPreview.effectivePct > 0
          ? loadPreview.effectivePct
          : rechargesData.commissionPctTigo,
      commissionPctClaro:
        loadCarrier === 'claro' && loadUpdateCommission && loadPreview.effectivePct > 0
          ? loadPreview.effectivePct
          : rechargesData.commissionPctClaro,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveRechargesData(nextData);
      const carrierLabel = loadCarrier === 'tigo' ? 'Tigo' : 'Claro';
      onRecordActivity?.(
        `Carga de saldo ${carrierLabel} (+${formatLempira(newLoad.balanceReceived)})`,
        `Costo pagado: ${formatLempira(newLoad.costPaid)} · Bono: ${formatLempira(newLoad.bonusAmount)} (${newLoad.effectivePct}%)`
      );
      showToast(
        `Saldo ${carrierLabel} cargado: +${formatLempira(newLoad.balanceReceived)} (Pagado: ${formatLempira(newLoad.costPaid)}).`,
        'success'
      );
      setShowLoadModal(false);
    } catch {
      showToast('Error al registrar la carga de saldo.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const amt = Number(expAmount);
    if (!expDescription.trim() || !amt || amt <= 0) {
      showToast('Completa la descripción y un monto válido para el gasto.', 'warning');
      return;
    }

    const now = Date.now();
    const newExpense: RechargeExpenseRecord = {
      id: `rech_exp_${now}_${Math.random().toString(36).slice(2, 7)}`,
      carrier: expCarrier,
      category: expCategory,
      description: expDescription.trim(),
      amount: Number(amt.toFixed(2)),
      recordedBy: actorName,
      timestamp: now,
      date: getLocalDateKey(now),
    };

    setIsSaving(true);
    try {
      await onSaveRechargesData({
        ...rechargesData,
        expenses: [newExpense, ...rechargesData.expenses],
        updatedAt: now,
      });
      onRecordActivity?.(
        `Gasto en Recargas (${formatLempira(newExpense.amount)})`,
        `${EXPENSE_CATEGORY_LABELS[newExpense.category]}: ${newExpense.description}`
      );
      showToast(`Gasto de ${formatLempira(newExpense.amount)} registrado.`, 'success');
      setExpDescription('');
      setExpAmount('');
      setShowExpenseModal(false);
    } catch {
      showToast('Error al guardar el gasto.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const openConfigModal = () => {
    setCfgRealBalanceTigo(String(balances.tigo));
    setCfgRealBalanceClaro(String(balances.claro));
    setCfgCommTigo(String(rechargesData.commissionPctTigo));
    setCfgCommClaro(String(rechargesData.commissionPctClaro));
    setCfgLowTigo(String(rechargesData.lowBalanceThresholdTigo));
    setCfgLowClaro(String(rechargesData.lowBalanceThresholdClaro));
    setShowConfigModal(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const desiredTigo = Number(cfgRealBalanceTigo);
    const desiredClaro = Number(cfgRealBalanceClaro);
    const commTigo = Math.max(0, Math.min(100, Number(cfgCommTigo) || 0));
    const commClaro = Math.max(0, Math.min(100, Number(cfgCommClaro) || 0));
    const lowTigo = Math.max(0, Number(cfgLowTigo) || 0);
    const lowClaro = Math.max(0, Number(cfgLowClaro) || 0);

    // Compute exact initialBalance offsets so current displayed balance equals desired real balance
    const nextInitTigo = !isNaN(desiredTigo)
      ? Number((desiredTigo - balances.loadsTigo + balances.soldTigo).toFixed(2))
      : rechargesData.initialBalanceTigo;
    const nextInitClaro = !isNaN(desiredClaro)
      ? Number((desiredClaro - balances.loadsClaro + balances.soldClaro).toFixed(2))
      : rechargesData.initialBalanceClaro;

    setIsSaving(true);
    try {
      await onSaveRechargesData({
        ...rechargesData,
        initialBalanceTigo: Math.max(0, nextInitTigo),
        initialBalanceClaro: Math.max(0, nextInitClaro),
        commissionPctTigo: commTigo,
        commissionPctClaro: commClaro,
        lowBalanceThresholdTigo: lowTigo,
        lowBalanceThresholdClaro: lowClaro,
        updatedAt: Date.now(),
      });
      onRecordActivity?.(
        'Actualizó configuración y saldos de Recargas Tigo/Claro',
        `Saldo Tigo: ${formatLempira(desiredTigo || 0)} (${commTigo}%) · Saldo Claro: ${formatLempira(desiredClaro || 0)} (${commClaro}%)`
      );
      showToast('Saldos reales y comisiones actualizados correctamente.', 'success');
      setShowConfigModal(false);
    } catch {
      showToast('No se pudo guardar la configuración.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkCreditPaid = async (sale: RechargeSaleRecord) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const now = Date.now();
      const updatedSales = rechargesData.sales.map((s) =>
        s.id === sale.id ? { ...s, isPaid: true, paidAt: now } : s
      );
      await onSaveRechargesData({
        ...rechargesData,
        sales: updatedSales,
        updatedAt: now,
      });
      onRecordActivity?.(
        `Cobró recarga fiada (${formatLempira(sale.amountCharged)})`,
        `Cliente: ${sale.customerName || 'Sin nombre'} · ${sale.carrier.toUpperCase()}`
      );
      showToast(`Fiado de ${sale.customerName || 'cliente'} marcado como pagado.`, 'success');
    } catch {
      showToast('Error al actualizar estado de cobro.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || isSaving) return;
    setIsSaving(true);
    try {
      const now = Date.now();
      const nextData: RechargesStoreData = {
        ...rechargesData,
        sales:
          confirmDelete.kind === 'sale'
            ? rechargesData.sales.filter((s) => s.id !== confirmDelete.id)
            : rechargesData.sales,
        balanceLoads:
          confirmDelete.kind === 'load'
            ? rechargesData.balanceLoads.filter((l) => l.id !== confirmDelete.id)
            : rechargesData.balanceLoads,
        expenses:
          confirmDelete.kind === 'expense'
            ? rechargesData.expenses.filter((e) => e.id !== confirmDelete.id)
            : rechargesData.expenses,
        updatedAt: now,
      };
      await onSaveRechargesData(nextData);
      onRecordActivity?.(`Eliminó movimiento de Recargas`, confirmDelete.label);
      showToast('Registro eliminado y saldos recalculados.', 'info');
      setConfirmDelete(null);
    } catch {
      showToast('Error al eliminar el registro.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintReport = () => {
    const storeTitle = escapeHtml(storeSettings.storeName || 'Mi Tienda');
    const periodTitle = escapeHtml(getPeriodLabel(period));
    const generatedAt = new Date().toLocaleString('es-HN');

    const salesRowsHtml = filteredSales
      .slice(0, 120)
      .map(
        (s) => `
        <tr>
          <td>${escapeHtml(formatDateTimeShort(s.timestamp))}</td>
          <td><strong>${s.carrier === 'tigo' ? 'TIGO' : 'CLARO'}</strong></td>
          <td>${escapeHtml(s.packageName || (s.type === 'paquete' ? 'Paquete' : 'Recarga'))}${
          s.phoneNumber ? ` · ${escapeHtml(s.phoneNumber)}` : ''
        }${s.customerName ? ` (${escapeHtml(s.customerName)})` : ''}</td>
          <td>${
            s.paymentMethod === 'cash'
              ? 'Efectivo'
              : s.paymentMethod === 'transfer'
              ? 'Transferencia'
              : s.isPaid
              ? 'Fiado (Pagado)'
              : 'Fiado (Pendiente)'
          }</td>
          <td style="text-align:right;font-variant-numeric:tabular-nums;">${formatLempira(s.amountCharged)}</td>
          <td style="text-align:right;font-variant-numeric:tabular-nums;color:#047857;font-weight:600;">${formatLempira(s.profitAmount)}</td>
        </tr>`
      )
      .join('');

    const htmlBody = `
      <style>
        .rech-wrap { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; font-size: 12px; }
        .rech-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
        .rech-header h1 { margin: 0 0 4px 0; font-size: 20px; }
        .rech-meta { color: #475569; font-size: 11px; }
        .rech-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
        .rech-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
        .rech-card-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
        .rech-card-val { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .rech-balances { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px; }
        .rech-bal-tigo { border: 1px solid #00377B; background: #eff6ff; }
        .rech-bal-claro { border: 1px solid #DA291C; background: #fef2f2; }
        .rech-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .rech-table th { background: #f1f5f9; text-align: left; padding: 7px 8px; font-size: 11px; border-bottom: 1px solid #cbd5e1; }
        .rech-table td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
      </style>
      <div class="rech-wrap">
        <div class="rech-header">
          <div>
            <h1>Reporte de Recargas Tigo y Claro</h1>
            <div class="rech-meta">${storeTitle} · Período: <strong>${periodTitle}</strong></div>
          </div>
          <div class="rech-meta" style="text-align:right;">Generado: ${escapeHtml(generatedAt)}<br/>Usuario: ${escapeHtml(actorName)}</div>
        </div>

        <div class="rech-balances">
          <div class="rech-card rech-bal-tigo">
            <div class="rech-card-label" style="color:#00377B;">Saldo Disponible Tigo (${rechargesData.commissionPctTigo}% comisión)</div>
            <div class="rech-card-val" style="color:#00377B;">${formatLempira(balances.tigo)}</div>
            <div class="rech-meta">Ventas período: ${formatLempira(periodMetrics.tigoSalesTotal)} (${periodMetrics.tigoCount}) · Ganancia: ${formatLempira(periodMetrics.tigoProfit)}</div>
          </div>
          <div class="rech-card rech-bal-claro">
            <div class="rech-card-label" style="color:#DA291C;">Saldo Disponible Claro (${rechargesData.commissionPctClaro}% comisión)</div>
            <div class="rech-card-val" style="color:#DA291C;">${formatLempira(balances.claro)}</div>
            <div class="rech-meta">Ventas período: ${formatLempira(periodMetrics.claroSalesTotal)} (${periodMetrics.claroCount}) · Ganancia: ${formatLempira(periodMetrics.claroProfit)}</div>
          </div>
        </div>

        <div class="rech-grid">
          <div class="rech-card">
            <div class="rech-card-label">Ventas Totales</div>
            <div class="rech-card-val">${formatLempira(periodMetrics.totalSalesCharged)}</div>
          </div>
          <div class="rech-card">
            <div class="rech-card-label">Compras de Saldo</div>
            <div class="rech-card-val">${formatLempira(periodMetrics.totalLoadsCost)}</div>
          </div>
          <div class="rech-card">
            <div class="rech-card-label">Gastos Operativos</div>
            <div class="rech-card-val" style="color:#b91c1c;">${formatLempira(periodMetrics.totalExpenses)}</div>
          </div>
          <div class="rech-card">
            <div class="rech-card-label">Ganancia Neta</div>
            <div class="rech-card-val" style="color:#047857;">${formatLempira(periodMetrics.netProfit)}</div>
          </div>
        </div>

        <h3 style="margin:0 0 6px 0;">Detalle de Ventas (${filteredSales.length})</h3>
        <table class="rech-table">
          <thead>
            <tr>
              <th>Fecha / Hora</th>
              <th>Operador</th>
              <th>Detalle / Teléfono</th>
              <th>Pago</th>
              <th style="text-align:right;">Cobrado</th>
              <th style="text-align:right;">Ganancia</th>
            </tr>
          </thead>
          <tbody>
            ${salesRowsHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:16px;">Sin ventas registradas en este período.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    printHtmlDocument(
      htmlBody,
      `Reporte Recargas - ${storeSettings.storeName || 'Tienda'}`,
      'letter',
      storeSettings
    );
  };

  const tigoLow = balances.tigo <= rechargesData.lowBalanceThresholdTigo;
  const claroLow = balances.claro <= rechargesData.lowBalanceThresholdClaro;

  return (
    <div className="flex-1 min-h-0 w-full h-full overflow-y-auto overflow-x-hidden bg-slate-50">
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5 pb-24 sm:pb-12">
      {/* TOP BAR */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Smartphone className="w-6 h-6 text-[#00377B] shrink-0" />
            <span>Recargas Tigo y Claro</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Control en tiempo real de saldos electrónicos, ventas, compras de saldo, gastos y ganancia neta.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period Segmented Selector */}
          <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
            {(
              [
                { id: 'today', label: 'Hoy' },
                { id: '7days', label: '7 días' },
                { id: 'month', label: 'Mes' },
                { id: 'all', label: 'Todo' },
              ] as { id: PeriodFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openLoadBalanceModal(saleCarrier)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#00377B] hover:bg-[#00295c] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Cargar Saldo</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExpenseModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <MinusCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Gasto</span>
          </button>

          <button
            type="button"
            onClick={openConfigModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Ajustar Saldos</span>
          </button>

          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="hidden sm:inline">Reporte PDF</span>
          </button>
        </div>
      </div>

      {/* CARRIER BALANCE STRIP (TIGO & CLARO) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* TIGO BALANCE CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#00377B]" />
                <span className="text-sm font-bold text-[#00377B] tracking-wide uppercase">
                  Saldo Tigo Disponible
                </span>
              </div>
              <div className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {formatLempira(balances.tigo)}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>Comisión: {rechargesData.commissionPctTigo}%</span>
                <span>•</span>
                <span>Ventas ({getPeriodLabel(period)}): {formatLempira(periodMetrics.tigoSalesTotal)}</span>
                <span>•</span>
                <span className="text-emerald-700 font-semibold">
                  Ganancia: {formatLempira(periodMetrics.tigoProfit)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openLoadBalanceModal('tigo')}
              className="px-3 py-1.5 rounded-lg bg-[#00377B]/10 hover:bg-[#00377B]/15 text-[#00377B] text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              + Cargar Tigo
            </button>
          </div>

          {tigoLow && (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Saldo Tigo bajo (límite configurado: {formatLempira(rechargesData.lowBalanceThresholdTigo)}). Considera recargar tu chip.
              </span>
            </div>
          )}
        </div>

        {/* CLARO BALANCE CARD */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#DA291C]" />
                <span className="text-sm font-bold text-[#DA291C] tracking-wide uppercase">
                  Saldo Claro Disponible
                </span>
              </div>
              <div className="mt-2 text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {formatLempira(balances.claro)}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>Comisión: {rechargesData.commissionPctClaro}%</span>
                <span>•</span>
                <span>Ventas ({getPeriodLabel(period)}): {formatLempira(periodMetrics.claroSalesTotal)}</span>
                <span>•</span>
                <span className="text-emerald-700 font-semibold">
                  Ganancia: {formatLempira(periodMetrics.claroProfit)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openLoadBalanceModal('claro')}
              className="px-3 py-1.5 rounded-lg bg-[#DA291C]/10 hover:bg-[#DA291C]/15 text-[#DA291C] text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              + Cargar Claro
            </button>
          </div>

          {claroLow && (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Saldo Claro bajo (límite configurado: {formatLempira(rechargesData.lowBalanceThresholdClaro)}). Considera recargar tu chip.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* FINANCIAL SUMMARY ROW (4 CLEAN METRICS) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Ventas ({getPeriodLabel(period)})</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {formatLempira(periodMetrics.totalSalesCharged)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {periodMetrics.periodSales.length} recargas · Efectivo {formatLempira(periodMetrics.cashSales)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Compras de Saldo</span>
            <ArrowDownCircle className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {formatLempira(periodMetrics.totalLoadsCost)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Recibido: {formatLempira(periodMetrics.totalLoadsBalance)} ({periodMetrics.periodLoads.length} cargas)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Gastos Operativos</span>
            <Receipt className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-rose-700 tabular-nums">
            {formatLempira(periodMetrics.totalExpenses)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {periodMetrics.periodExpenses.length} gastos · Fiados pend.: {formatLempira(periodMetrics.unpaidCreditsTotal)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Ganancia Neta</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div
            className={`mt-1.5 text-xl sm:text-2xl font-bold tabular-nums ${
              periodMetrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatLempira(periodMetrics.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Comisiones brutas: {formatLempira(periodMetrics.grossProfit)}
          </div>
        </div>
      </div>

      {/* MAIN WORKSPACE: FAST SALE FORM + HISTORY LEDGER */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: QUICK RECHARGE POS FORM (5 COLS) */}
        <form
          onSubmit={handleRegisterSale}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Registrar Venta Rápida</h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              Saldo total: {formatLempira(balances.total)}
            </span>
          </div>

          {/* Carrier Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSaleCarrier('tigo')}
              className={`py-2.5 px-3 rounded-lg text-sm font-bold border transition-colors cursor-pointer ${
                saleCarrier === 'tigo'
                  ? 'bg-[#00377B] text-white border-[#00377B]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              TIGO
            </button>
            <button
              type="button"
              onClick={() => setSaleCarrier('claro')}
              className={`py-2.5 px-3 rounded-lg text-sm font-bold border transition-colors cursor-pointer ${
                saleCarrier === 'claro'
                  ? 'bg-[#DA291C] text-white border-[#DA291C]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              CLARO
            </button>
          </div>

          {/* Sale Type Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSaleType('recarga')}
              className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                saleType === 'recarga'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Recarga Normal
            </button>
            <button
              type="button"
              onClick={() => setSaleType('paquete')}
              className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                saleType === 'paquete'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Super Recarga / Paquete
            </button>
          </div>

          {/* Quick Package Selector if Paquete */}
          {saleType === 'paquete' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PACKAGES[saleCarrier].map((pkg) => (
                  <button
                    key={pkg.label}
                    type="button"
                    onClick={() => {
                      setPackageName(pkg.label);
                      setSaleAmountInput(String(pkg.amount));
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      packageName === pkg.label
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {pkg.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="Nombre del paquete (opcional)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
              />
            </div>
          )}

          {/* Quick Amount Buttons */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Monto de Recarga (L.)
            </label>
            <div className="grid grid-cols-4 gap-1.5 mb-2">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSaleAmountInput(String(amt))}
                  className={`py-2 rounded-lg text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
                    Number(saleAmountInput) === amt
                      ? saleCarrier === 'tigo'
                        ? 'bg-[#00377B] text-white border-[#00377B]'
                        : 'bg-[#DA291C] text-white border-[#DA291C]'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  L.{amt}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Monto exacto (L.)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={saleAmountInput}
                  onChange={(e) => setSaleAmountInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Cobro extra servicio (L.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={extraFeeInput}
                  onChange={(e) => setExtraFeeInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-semibold tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Phone & Customer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Teléfono (opcional)
              </label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Ej: 9988-7766"
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Cliente {paymentMethod === 'credit' ? '(requerido)' : '(opcional)'}
              </label>
              <input
                type="text"
                required={paymentMethod === 'credit'}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={paymentMethod === 'credit' ? 'Nombre para fiado' : 'Nombre cliente'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
              />
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Forma de Pago
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'cash', label: 'Efectivo', icon: Banknote },
                  { id: 'transfer', label: 'Transferencia', icon: Building2 },
                  { id: 'credit', label: 'Fiado', icon: CreditCard },
                ] as const
              ).map((pm) => {
                const Icon = pm.icon;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentMethod === pm.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{pm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Calculation Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Total a cobrar al cliente:</span>
              <span className="font-bold text-slate-900 text-sm tabular-nums">
                {formatLempira(salePreview.amountCharged)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                Ganancia estimada ({salePreview.commissionPct}%{salePreview.extraFee > 0 ? ` + L.${salePreview.extraFee}` : ''}):
              </span>
              <span className="font-bold text-emerald-700 tabular-nums">
                +{formatLempira(salePreview.profitAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200">
              <span className="text-slate-600">
                Saldo {saleCarrier === 'tigo' ? 'Tigo' : 'Claro'} tras venta:
              </span>
              <span
                className={`font-bold tabular-nums ${
                  salePreview.insufficient ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {formatLempira(salePreview.balanceAfter)}
              </span>
            </div>
            {salePreview.insufficient && (
              <p className="text-[11px] text-rose-700 pt-0.5">
                Tu saldo registrado en {saleCarrier === 'tigo' ? 'Tigo' : 'Claro'} es menor a esta recarga. Puedes cargar o ajustar tu saldo cuando gustes.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSaving || salePreview.balanceDeducted <= 0}
            className={`w-full py-3 px-4 rounded-lg text-sm font-bold text-white transition-colors cursor-pointer disabled:opacity-50 ${
              saleCarrier === 'tigo'
                ? 'bg-[#00377B] hover:bg-[#00295c]'
                : 'bg-[#DA291C] hover:bg-[#b81f14]'
            }`}
          >
            {isSaving
              ? 'Guardando...'
              : `Registrar Venta ${saleCarrier === 'tigo' ? 'Tigo' : 'Claro'} · ${formatLempira(salePreview.amountCharged)}`}
          </button>
        </form>

        {/* RIGHT: HISTORY & LEDGER (7 COLS) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Tabs Header */}
          <div className="border-b border-slate-200 px-4 pt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'sales', label: 'Ventas', count: periodMetrics.periodSales.length },
                  { id: 'loads', label: 'Cargas de Saldo', count: periodMetrics.periodLoads.length },
                  { id: 'expenses', label: 'Gastos', count: periodMetrics.periodExpenses.length },
                  { id: 'credits', label: 'Fiados Pend.', count: periodMetrics.unpaidCredits.length },
                ] as { id: HistoryTab; label: string; count: number }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveHistoryTab(tab.id)}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    activeHistoryTab === tab.id
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tab.label}{' '}
                  <span className="ml-1 text-[11px] text-slate-400 tabular-nums">({tab.count})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Search & Carrier Filter Bar */}
          <div className="p-3.5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por teléfono, cliente, paquete o concepto..."
                className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>

            <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5 self-start sm:self-auto">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'tigo', label: 'Tigo' },
                  { id: 'claro', label: 'Claro' },
                ] as const
              ).map((cf) => (
                <button
                  key={cf.id}
                  type="button"
                  onClick={() => setCarrierFilter(cf.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    carrierFilter === cf.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cf.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ledger Content */}
          <div className="overflow-x-auto">
            {activeHistoryTab === 'sales' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Operador / Fecha</th>
                    <th className="py-2.5 px-3">Detalle</th>
                    <th className="py-2.5 px-3 text-right">Cobrado</th>
                    <th className="py-2.5 px-3 text-right">Ganancia</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                        No hay ventas de recargas registradas en {getPeriodLabel(period).toLowerCase()}.
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 align-top">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                s.carrier === 'tigo' ? 'bg-[#00377B]' : 'bg-[#DA291C]'
                              }`}
                            />
                            <span
                              className={`text-xs font-bold ${
                                s.carrier === 'tigo' ? 'text-[#00377B]' : 'text-[#DA291C]'
                              }`}
                            >
                              {s.carrier === 'tigo' ? 'TIGO' : 'CLARO'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {formatDateTimeShort(s.timestamp)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="text-xs font-semibold text-slate-800">
                            {s.packageName || (s.type === 'paquete' ? 'Paquete' : 'Recarga')}
                            {s.phoneNumber ? ` · ${s.phoneNumber}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {s.customerName ? `${s.customerName} · ` : ''}
                            {s.paymentMethod === 'cash'
                              ? 'Efectivo'
                              : s.paymentMethod === 'transfer'
                              ? 'Transferencia'
                              : s.isPaid
                              ? 'Fiado (Pagado)'
                              : 'Fiado (Pendiente)'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-top font-semibold text-slate-900 tabular-nums text-xs sm:text-sm">
                          {formatLempira(s.amountCharged)}
                          {s.extraFee > 0 && (
                            <div className="text-[10px] text-slate-400 font-normal">
                              Saldo: {formatLempira(s.balanceDeducted)}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top font-semibold text-emerald-700 tabular-nums text-xs sm:text-sm">
                          +{formatLempira(s.profitAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top">
                          <div className="inline-flex items-center gap-1.5">
                            {s.paymentMethod === 'credit' && !s.isPaid && (
                              <button
                                type="button"
                                onClick={() => handleMarkCreditPaid(s)}
                                className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Cobrar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  kind: 'sale',
                                  id: s.id,
                                  label: `Venta ${s.carrier.toUpperCase()} de ${formatLempira(s.amountCharged)}`,
                                })
                              }
                              title="Eliminar venta y devolver saldo"
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {activeHistoryTab === 'loads' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Operador / Fecha</th>
                    <th className="py-2.5 px-3">Proveedor / Ref.</th>
                    <th className="py-2.5 px-3 text-right">Pagado</th>
                    <th className="py-2.5 px-3 text-right">Saldo Recibido</th>
                    <th className="py-2.5 px-3 text-right">Bono</th>
                    <th className="py-2.5 px-3 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredLoads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                        No hay compras/cargas de saldo registradas en este período.
                      </td>
                    </tr>
                  ) : (
                    filteredLoads.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 align-top">
                          <span
                            className={`text-xs font-bold ${
                              l.carrier === 'tigo' ? 'text-[#00377B]' : 'text-[#DA291C]'
                            }`}
                          >
                            {l.carrier === 'tigo' ? 'TIGO' : 'CLARO'}
                          </span>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateTimeShort(l.timestamp)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top text-xs text-slate-700">
                          <div className="font-medium">{l.providerName || 'Distribuidor'}</div>
                          {(l.reference || l.notes) && (
                            <div className="text-[11px] text-slate-400">
                              {[l.reference, l.notes].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top text-xs font-semibold text-slate-700 tabular-nums">
                          {formatLempira(l.costPaid)}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top text-xs font-bold text-slate-900 tabular-nums">
                          +{formatLempira(l.balanceReceived)}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top text-xs font-semibold text-emerald-700 tabular-nums">
                          {formatLempira(l.bonusAmount)}
                          <div className="text-[10px] text-slate-400 font-normal">
                            {l.effectivePct}%
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'load',
                                id: l.id,
                                label: `Carga ${l.carrier.toUpperCase()} de ${formatLempira(l.balanceReceived)}`,
                              })
                            }
                            title="Eliminar carga de saldo"
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {activeHistoryTab === 'expenses' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Fecha / Categoría</th>
                    <th className="py-2.5 px-3">Descripción</th>
                    <th className="py-2.5 px-3 text-right">Monto</th>
                    <th className="py-2.5 px-3 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400 text-xs">
                        No hay gastos operativos registrados en este período.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 align-top">
                          <div className="text-xs font-semibold text-slate-800">
                            {EXPENSE_CATEGORY_LABELS[e.category]}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateTimeShort(e.timestamp)} ·{' '}
                            {e.carrier === 'general' ? 'General' : e.carrier.toUpperCase()}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top text-xs text-slate-700">
                          {e.description}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top text-xs sm:text-sm font-bold text-rose-700 tabular-nums">
                          -{formatLempira(e.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'expense',
                                id: e.id,
                                label: `Gasto "${e.description}" (${formatLempira(e.amount)})`,
                              })
                            }
                            title="Eliminar gasto"
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {activeHistoryTab === 'credits' && (
              <div>
                <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200/70 flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-900">
                    Total fiados pendientes de cobro:
                  </span>
                  <span className="font-bold text-amber-900 tabular-nums text-sm">
                    {formatLempira(periodMetrics.unpaidCreditsTotal)}
                  </span>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 px-4">Cliente / Teléfono</th>
                      <th className="py-2.5 px-3">Operador / Fecha</th>
                      <th className="py-2.5 px-3 text-right">Saldo Pendiente</th>
                      <th className="py-2.5 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredCredits.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-slate-400 text-xs">
                          No hay recargas fiadas pendientes de cobro.
                        </td>
                      </tr>
                    ) : (
                      filteredCredits.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 align-top">
                            <div className="text-xs font-bold text-slate-900">
                              {s.customerName || 'Sin nombre'}
                            </div>
                            {s.phoneNumber && (
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                Tel: {s.phoneNumber}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <span
                              className={`text-xs font-bold ${
                                s.carrier === 'tigo' ? 'text-[#00377B]' : 'text-[#DA291C]'
                              }`}
                            >
                              {s.carrier === 'tigo' ? 'TIGO' : 'CLARO'}
                            </span>
                            <div className="text-[11px] text-slate-400 tabular-nums">
                              {formatDateTimeShort(s.timestamp)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right align-top text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                            {formatLempira(s.amountCharged)}
                          </td>
                          <td className="py-2.5 px-3 text-right align-top">
                            <button
                              type="button"
                              onClick={() => handleMarkCreditPaid(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Marcar Pagado</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== MODAL: CARGAR SALDO (COMPRA) ==================== */}
      {showLoadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] flex flex-col shadow-xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
              <h3 className="text-base font-bold text-slate-900">Cargar / Comprar Saldo</h3>
              <button
                type="button"
                onClick={() => setShowLoadModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBalanceLoad} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLoadCarrier('tigo')}
                  className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                    loadCarrier === 'tigo'
                      ? 'bg-[#00377B] text-white border-[#00377B]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  TIGO
                </button>
                <button
                  type="button"
                  onClick={() => setLoadCarrier('claro')}
                  className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                    loadCarrier === 'claro'
                      ? 'bg-[#DA291C] text-white border-[#DA291C]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  CLARO
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Saldo Recibido (L.)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={loadBalanceReceived}
                    onChange={(e) => setLoadBalanceReceived(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Costo Pagado (L.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={loadCostPaid}
                    onChange={(e) => setLoadCostPaid(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Bono / Ganancia en esta carga:</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {formatLempira(loadPreview.bonus)} ({loadPreview.effectivePct}%)
                  </span>
                </div>
                {loadPreview.effectivePct > 0 && (
                  <label className="flex items-center gap-2 pt-1.5 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={loadUpdateCommission}
                      onChange={(e) => setLoadUpdateCommission(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      Usar {loadPreview.effectivePct}% como comisión actual de{' '}
                      {loadCarrier === 'tigo' ? 'Tigo' : 'Claro'}
                    </span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Proveedor (opcional)
                  </label>
                  <input
                    type="text"
                    value={loadProvider}
                    onChange={(e) => setLoadProvider(e.target.value)}
                    placeholder="Ej: Distribuidor / Banco"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Referencia (opcional)
                  </label>
                  <input
                    type="text"
                    value={loadReference}
                    onChange={(e) => setLoadReference(e.target.value)}
                    placeholder="# Comprobante"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLoadModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className={`px-4 py-2 rounded-lg text-xs font-bold text-white cursor-pointer ${
                    loadCarrier === 'tigo'
                      ? 'bg-[#00377B] hover:bg-[#00295c]'
                      : 'bg-[#DA291C] hover:bg-[#b81f14]'
                  }`}
                >
                  {isSaving ? 'Guardando...' : 'Guardar Carga de Saldo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: REGISTRAR GASTO ==================== */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md max-h-[90vh] flex flex-col shadow-xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
              <h3 className="text-base font-bold text-slate-900">Registrar Gasto Operativo</h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descripción del gasto
                </label>
                <input
                  type="text"
                  required
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="Ej: Pago de internet, comisión bancaria, transporte"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as RechargeExpenseCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {(Object.keys(EXPENSE_CATEGORY_LABELS) as RechargeExpenseCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {EXPENSE_CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Monto (L.)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Asociar gasto a
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'general', label: 'General' },
                      { id: 'tigo', label: 'Tigo' },
                      { id: 'claro', label: 'Claro' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExpCarrier(opt.id)}
                      className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                        expCarrier === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
                >
                  {isSaving ? 'Guardando...' : 'Registrar Gasto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: AJUSTAR SALDOS Y COMISIONES ==================== */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ajustar Saldos Reales y Comisiones
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cuadra el saldo exacto que tienes hoy en tus chips Tigo y Claro y configura tus % de ganancia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-5 space-y-5 overflow-y-auto">
              {/* Tigo section */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#00377B] uppercase tracking-wide">
                  <span className="w-2 h-2 rounded-full bg-[#00377B]" />
                  Configuración Tigo
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Saldo Real Actual (L.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={cfgRealBalanceTigo}
                      onChange={(e) => setCfgRealBalanceTigo(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Comisión (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={cfgCommTigo}
                      onChange={(e) => setCfgCommTigo(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Alerta Bajo (L.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={cfgLowTigo}
                      onChange={(e) => setCfgLowTigo(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-semibold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Claro section */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex items-center gap-2 text-xs font-bold text-[#DA291C] uppercase tracking-wide">
                  <span className="w-2 h-2 rounded-full bg-[#DA291C]" />
                  Configuración Claro
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Saldo Real Actual (L.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={cfgRealBalanceClaro}
                      onChange={(e) => setCfgRealBalanceClaro(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Comisión (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={cfgCommClaro}
                      onChange={(e) => setCfgCommClaro(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-bold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Alerta Bajo (L.)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={cfgLowClaro}
                      onChange={(e) => setCfgLowClaro(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-semibold tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
                  <span>Guardar Ajustes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRMAR ELIMINACIÓN ==================== */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm shadow-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Confirmar eliminación</h3>
            <p className="text-sm text-slate-600">
              ¿Eliminar <strong>{confirmDelete.label}</strong>? El saldo disponible y las ganancias se recalcularán automáticamente.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSaving}
                className="px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
              >
                {isSaving ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
