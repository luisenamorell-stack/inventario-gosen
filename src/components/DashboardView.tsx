import React, { useEffect, useRef, useMemo, useState } from 'react';
import { Product, AuditHistoryRecord, SaleRecord, StoreExpenseRecord } from '../types';
import {
  Box,
  Layers,
  TrendingUp,
  AlertTriangle,
  Plus,
  QrCode,
  Bell,
  ArrowRight,
  ShieldCheck,
  FileSignature,
  Check,
  ArrowDown,
  ArrowUp,
  ShoppingCart,
  Truck,
  DollarSign,
  Percent,
  Wallet,
  Receipt,
  Users,
  Trophy
} from 'lucide-react';
import Chart from 'chart.js/auto';
import {
  DashboardStatCardsSkeleton,
  DashboardLowStockSkeleton,
} from './SkeletonLoaders';
import { ProductRotationPanel } from './ProductRotationPanel';

interface DashboardViewProps {
  inventory: Product[];
  auditHistory: AuditHistoryRecord[];
  sales?: SaleRecord[];
  expenses?: StoreExpenseRecord[];
  isLoading?: boolean;
  canViewCosts?: boolean;
  onOpenNewProduct: () => void;
  onStartAudit: () => void;
  onNavigateToSales?: () => void;
  onNavigateToPurchases?: () => void;
  onNavigateToExpenses?: () => void;
  onNavigateToCredits?: () => void;
  onFilterInventoryByCode: (code: string) => void;
  onNavigateToAudit: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  inventory,
  auditHistory,
  sales = [],
  expenses = [],
  isLoading = false,
  canViewCosts = true,
  onOpenNewProduct,
  onStartAudit,
  onNavigateToSales,
  onNavigateToPurchases,
  onNavigateToExpenses,
  onNavigateToCredits,
  onFilterInventoryByCode,
  onNavigateToAudit,
}) => {
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);
  const [financePeriod, setFinancePeriod] = useState<'month' | 'today' | 'all'>('month');

  // Compute inventory & profit metrics with useMemo for instantaneous rendering
  const {
    totalModels,
    totalStock,
    totalValue,
    totalRetailValue,
    projectedInventoryProfit,
    avgInventoryMarginPct,
    lowStockItems,
    periodGrossProfit,
    periodSalesNetRevenue,
    periodExpensesTotal,
    periodNetFreeProfit,
    periodSalesCount,
    periodExpensesCount,
    pendingCreditBalanceTotal,
    pendingCreditCount,
  } = useMemo(() => {
    let stockSum = 0;
    let costSum = 0;
    let retailSum = 0;
    const lowItems: Product[] = [];
    const costByCode = new Map<string, number>();

    inventory.forEach((item) => {
      const st = Number(item.stock) || 0;
      const co = Number(item.cost) || 0;
      const pr = Number(item.price) || 0;
      const disc = Math.min(pr, Math.max(0, Number(item.discount) || 0));
      const finalPrice = Math.max(0, pr - disc);

      costByCode.set((item.code || '').trim().toLowerCase(), co);

      stockSum += st;
      costSum += st * co;
      retailSum += st * finalPrice;
      if (st <= 3) {
        lowItems.push(item);
      }
    });

    lowItems.sort((a, b) => Number(a.stock) - Number(b.stock));

    const invProfit = retailSum - costSum;
    const invMargin = retailSum > 0 ? (invProfit / retailSum) * 100 : 0;

    // Period boundaries
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const isWithinPeriod = (ts: number) => {
      if (financePeriod === 'today') return ts >= startOfToday;
      if (financePeriod === 'month') return ts >= startOfMonth;
      return true;
    };

    let salesNetRevSum = 0;
    let salesCostSum = 0;
    let salesCount = 0;
    let creditPendingSum = 0;
    let creditPendingTickets = 0;

    sales.forEach((s) => {
      if (s.status !== 'completed') return;

      // Track total pending accounts receivable ("Fiado")
      const due =
        s.balanceDue !== undefined
          ? Number(s.balanceDue)
          : s.paymentMethod === 'credit'
          ? Math.max(0, Number(s.total) - Number(s.amountPaid || 0))
          : 0;
      if (due > 0.01) {
        creditPendingSum += due;
        creditPendingTickets += 1;
      }

      if (!isWithinPeriod(s.timestamp || 0)) return;

      const netSaleRev = Math.max(
        0,
        (Number(s.subtotal) || Number(s.total) || 0) -
          (Number(s.discount) || 0) +
          (Number(s.shippingFee) || 0)
      );
      let saleCost = Number(s.shippingCost) || 0;
      (s.items || []).forEach((it) => {
        const unitCost =
          Number(it.cost) ||
          costByCode.get((it.code || '').trim().toLowerCase()) ||
          0;
        saleCost += unitCost * (Number(it.quantity) || 0);
      });
      salesNetRevSum += netSaleRev;
      salesCostSum += saleCost;
      salesCount += 1;
    });

    let expensesSum = 0;
    let expensesCount = 0;
    expenses.forEach((exp) => {
      if (!isWithinPeriod(exp.timestamp || 0)) return;
      expensesSum += Number(exp.amount) || 0;
      expensesCount += 1;
    });

    const grossProfit = salesNetRevSum - salesCostSum;
    const netFreeProfit = grossProfit - expensesSum;

    return {
      totalModels: inventory.length,
      totalStock: stockSum,
      totalValue: costSum,
      totalRetailValue: retailSum,
      projectedInventoryProfit: invProfit,
      avgInventoryMarginPct: invMargin,
      lowStockItems: lowItems.slice(0, 25),
      periodGrossProfit: grossProfit,
      periodSalesNetRevenue: salesNetRevSum,
      periodExpensesTotal: expensesSum,
      periodNetFreeProfit: netFreeProfit,
      periodSalesCount: salesCount,
      periodExpensesCount: expensesCount,
      pendingCreditBalanceTotal: creditPendingSum,
      pendingCreditCount: creditPendingTickets,
    };
  }, [inventory, sales, expenses, financePeriod]);

  const [chartStyle, setChartStyle] = useState<'doughnut' | 'pie'>('doughnut');

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { stock: number; models: number; value: number }>();
    inventory.forEach((item) => {
      const cat = (item.category || 'Otros').trim() || 'Otros';
      const st = Math.max(0, Number(item.stock) || 0);
      const pr = Number(item.price) || 0;
      const disc = Math.min(pr, Math.max(0, Number(item.discount) || 0));
      const finalPrice = Math.max(0, pr - disc);
      const prev = map.get(cat) || { stock: 0, models: 0, value: 0 };
      prev.stock += st;
      prev.models += 1;
      prev.value += st * finalPrice;
      map.set(cat, prev);
    });

    const palette = [
      { hex: '#10b981', bgClass: 'bg-emerald-500', textClass: 'text-emerald-600' },
      { hex: '#3b82f6', bgClass: 'bg-blue-500', textClass: 'text-blue-600' },
      { hex: '#8b5cf6', bgClass: 'bg-violet-500', textClass: 'text-violet-600' },
      { hex: '#f59e0b', bgClass: 'bg-amber-500', textClass: 'text-amber-600' },
      { hex: '#ec4899', bgClass: 'bg-pink-500', textClass: 'text-pink-600' },
      { hex: '#14b8a6', bgClass: 'bg-teal-500', textClass: 'text-teal-600' },
      { hex: '#6366f1', bgClass: 'bg-indigo-500', textClass: 'text-indigo-600' },
      { hex: '#f97316', bgClass: 'bg-orange-500', textClass: 'text-orange-600' },
      { hex: '#06b6d4', bgClass: 'bg-cyan-500', textClass: 'text-cyan-600' },
      { hex: '#ef4444', bgClass: 'bg-red-500', textClass: 'text-red-600' },
      { hex: '#84cc16', bgClass: 'bg-lime-500', textClass: 'text-lime-600' },
      { hex: '#a855f7', bgClass: 'bg-purple-500', textClass: 'text-purple-600' },
    ];

    const sorted = Array.from(map.entries())
      .map(([name, info]) => ({
        name,
        stock: info.stock,
        models: info.models,
        value: info.value,
      }))
      .sort((a, b) => b.stock - a.stock || b.models - a.models);

    const sumStock = sorted.reduce((acc, item) => acc + item.stock, 0);

    return sorted.map((item, idx) => {
      const swatch = palette[idx % palette.length];
      return {
        ...item,
        color: swatch.hex,
        bgClass: swatch.bgClass,
        textClass: swatch.textClass,
        percentage: sumStock > 0 ? (item.stock / sumStock) * 100 : 0,
      };
    });
  }, [inventory]);

  // Render Circular Chart.js (Doughnut / Pie)
  useEffect(() => {
    if (!chartCanvasRef.current) return;

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
    }

    const hasData = categoryBreakdown.length > 0 && categoryBreakdown.some((c) => c.stock > 0);
    const labels = hasData ? categoryBreakdown.map((c) => c.name) : ['Sin Stock'];
    const data = hasData ? categoryBreakdown.map((c) => c.stock) : [1];
    const colors = hasData ? categoryBreakdown.map((c) => c.color) : ['#e2e8f0'];

    chartInstanceRef.current = new Chart(chartCanvasRef.current, {
      type: chartStyle,
      data: {
        labels,
        datasets: [
          {
            label: 'Unidades en Stock',
            data,
            backgroundColor: colors,
            borderColor: '#ffffff',
            borderWidth: hasData ? 3 : 0,
            hoverOffset: 10,
            borderRadius: chartStyle === 'doughnut' && hasData ? 6 : 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: chartStyle === 'doughnut' ? '66%' : '0%',
        layout: {
          padding: 8,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            enabled: hasData,
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            titleFont: { size: 13, weight: 'bold' },
            bodyFont: { size: 12, weight: 'bold' },
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw) || 0;
                const pct =
                  totalStock > 0 ? ((val / totalStock) * 100).toFixed(1) : '0.0';
                return ` ${val.toLocaleString('es-HN')} unids (${pct}%)`;
              },
            },
          },
        },
      },
    });

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }
    };
  }, [categoryBreakdown, chartStyle, totalStock]);

  return (
    <div className="flex-1 min-h-0 p-3 sm:p-6 lg:p-8 h-full w-full overflow-y-auto scroll-container bg-slate-50/50 dark:bg-slate-950 transition-colors duration-200 pb-20 md:pb-24">
      {/* Header */}
      <header className="mb-4 sm:mb-8 flex flex-col md:flex-row md:justify-between md:items-end gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-white tracking-tight">
            Panel de Control
          </h1>
          <p className="text-xs sm:text-base text-slate-500 dark:text-slate-400 font-medium mt-0.5 sm:mt-1">
            Resumen general, finanzas operativas y métricas de tu inventario.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:gap-2.5 gap-2 w-full md:w-auto">
          {onNavigateToSales && (
            <button
              onClick={onNavigateToSales}
              className="min-h-[44px] bg-emerald-600 text-white px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-emerald-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shadow-emerald-600/20"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>Nueva Venta</span>
            </button>
          )}
          {onNavigateToExpenses && (
            <button
              onClick={onNavigateToExpenses}
              className="min-h-[44px] bg-rose-600 text-white px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-rose-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shadow-rose-600/20"
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span>Gastos / Caja</span>
            </button>
          )}
          {onNavigateToPurchases && (
            <button
              onClick={onNavigateToPurchases}
              className="min-h-[44px] bg-indigo-600 text-white px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-indigo-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shadow-indigo-600/20"
            >
              <Truck className="w-4 h-4 shrink-0" />
              <span>Ingresar Compra</span>
            </button>
          )}
          <button
            onClick={onOpenNewProduct}
            className="min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Nuevo Producto</span>
          </button>
          <button
            type="button"
            onClick={() => {
              document.getElementById('rotacion-articulos')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="min-h-[44px] bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-amber-100 dark:hover:bg-amber-950/80 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Top y Estancados</span>
          </button>
          <button
            onClick={onStartAudit}
            className="min-h-[44px] col-span-2 sm:col-span-1 bg-slate-900 dark:bg-slate-800 text-white px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-800 dark:hover:bg-slate-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer border border-slate-800"
          >
            <QrCode className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Auditar Stock</span>
          </button>
        </div>
      </header>

      {/* 4 Stat Cards */}
      {isLoading ? (
        <DashboardStatCardsSkeleton />
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6 mb-6">
        {/* Total Modelos */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800/80 flex items-center group hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-2xl mr-4 group-hover:scale-110 transition-transform shrink-0 border border-blue-100 dark:border-blue-900/40">
            <Box className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-400 font-bold uppercase tracking-wider mb-1">
              Total Modelos
            </p>
            <h3 className="text-3xl font-black text-slate-800 dark:text-white">{totalModels}</h3>
          </div>
        </div>

        {/* Unidades Físicas */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800/80 flex items-center group hover:border-emerald-200 dark:hover:border-emerald-800 transition-colors">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl mr-4 group-hover:scale-110 transition-transform shrink-0 border border-emerald-100 dark:border-emerald-900/40">
            <Layers className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-400 font-bold uppercase tracking-wider mb-1">
              Unidades Físicas
            </p>
            <h3 className="text-3xl font-black text-slate-800 dark:text-white">{totalStock}</h3>
          </div>
        </div>

        {/* Inversión Stock */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800/80 flex items-center group hover:border-purple-200 dark:hover:border-purple-800 transition-colors">
          <div className="w-14 h-14 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center text-2xl mr-4 group-hover:scale-110 transition-transform shrink-0 border border-purple-100 dark:border-purple-900/40">
            <TrendingUp className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-400 dark:text-slate-400 font-bold uppercase tracking-wider mb-1">
              Inversión Stock
            </p>
            <h3 className="text-2xl font-black text-slate-800 dark:text-white truncate" title={`L ${totalValue.toFixed(2)}`}>
              L {totalValue.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </h3>
          </div>
        </div>

        {/* Alertas Stock */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800/80 flex items-center group hover:border-orange-200 dark:hover:border-orange-800 transition-colors">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center text-2xl mr-4 group-hover:scale-110 transition-transform shrink-0 border border-orange-100 dark:border-orange-900/40">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-400 font-bold uppercase tracking-wider mb-1">
              Alertas Stock
            </p>
            <h3 className="text-3xl font-black text-slate-800 dark:text-white">{lowStockItems.length}</h3>
          </div>
        </div>
      </div>
      )}

      {/* Real Net Profit Formula Card: Utilidad Bruta de Ventas − Gastos Operativos = Ganancia Neta Libre */}
      {!isLoading && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800/80 p-4 sm:p-5 mb-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 shrink-0">
                <DollarSign className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-white uppercase tracking-wide">
                  Estado de Resultados Real (Utilidad Bruta − Gastos = Ganancia Neta Libre)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Cálculo automático descontando el costo de mercadería y los gastos operativos del local
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setFinancePeriod('today')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    financePeriod === 'today'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => setFinancePeriod('month')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    financePeriod === 'month'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Este Mes
                </button>
                <button
                  type="button"
                  onClick={() => setFinancePeriod('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    financePeriod === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Histórico
                </button>
              </div>

              {onNavigateToExpenses && (
                <button
                  type="button"
                  onClick={onNavigateToExpenses}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar Gasto</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 sm:gap-4">
            {/* 1. Utilidad Bruta de Ventas */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>1. Utilidad Bruta Ventas</span>
                <span className="text-emerald-600">{periodSalesCount} ventas</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1">
                L {periodGrossProfit.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Facturado neto: L {periodSalesNetRevenue.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            {/* 2. Menos Gastos Operativos */}
            <div
              onClick={onNavigateToExpenses}
              className="p-3.5 rounded-xl bg-rose-50/50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 cursor-pointer hover:border-rose-300 transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                <span>2. (−) Gastos del Local</span>
                <span>{periodExpensesCount} registros</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
                − L {periodExpensesTotal.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-rose-500/80 mt-0.5">
                Alquiler, energía, personal, bolsas, etc.
              </div>
            </div>

            {/* 3. Igual a Ganancia Neta Libre */}
            <div
              className={`p-3.5 rounded-xl border ${
                periodNetFreeProfit >= 0
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-rose-100/70 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                <span>3. (=) Ganancia Neta Libre</span>
                <span className="px-1.5 py-0.5 rounded bg-white/80 text-[10px] font-black">
                  Real
                </span>
              </div>
              <div
                className={`text-lg sm:text-xl font-black mt-1 ${
                  periodNetFreeProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {periodNetFreeProfit >= 0 ? '+ ' : '− '}L{' '}
                {Math.abs(periodNetFreeProfit).toLocaleString('es-HN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Ganancia en Stock: +L {projectedInventoryProfit.toLocaleString('es-HN', { maximumFractionDigits: 0 })} ({avgInventoryMarginPct.toFixed(0)}%)
              </div>
            </div>

            {/* 4. Cartera por Cobrar (Fiado) */}
            <div
              onClick={onNavigateToCredits}
              className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 cursor-pointer hover:border-amber-300 transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  <span>Cuentas por Cobrar</span>
                </span>
                <span>{pendingCreditCount} pendientes</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-amber-700 dark:text-amber-400 mt-1">
                L {pendingCreditBalanceTotal.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-amber-700/80 mt-0.5 flex items-center justify-between">
                <span>Ventas al Crédito / Fiado</span>
                <span className="underline font-bold">Cobrar →</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content: Chart + Critical Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Category Circular Chart (2 Cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col min-h-[360px]">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-white">
                Distribución de Stock por Categoría
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Proporción circular de unidades físicas disponibles ({categoryBreakdown.length}{' '}
                {categoryBreakdown.length === 1 ? 'categoría' : 'categorías'})
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setChartStyle('doughnut')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    chartStyle === 'doughnut'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Anillo
                </button>
                <button
                  type="button"
                  onClick={() => setChartStyle('pie')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    chartStyle === 'pie'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Circular
                </button>
              </div>
              <span className="hidden sm:inline-flex text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-3 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800">
                {totalStock.toLocaleString('es-HN')} unids
              </span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-5 items-center min-h-[260px]">
            {/* Left: Circular Doughnut / Pie Canvas */}
            <div className="md:col-span-6 relative flex items-center justify-center h-[240px] sm:h-[265px] w-full">
              {isLoading && (
                <div className="absolute inset-0 z-10 bg-white dark:bg-slate-900 flex items-center justify-center p-4">
                  <div className="w-44 h-44 rounded-full border-[18px] border-slate-200 dark:border-slate-800 animate-pulse" />
                </div>
              )}
              <canvas ref={chartCanvasRef}></canvas>

              {/* Center Total Overlay when in Doughnut Ring mode */}
              {!isLoading && chartStyle === 'doughnut' && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Total Stock
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-white leading-tight tabular-nums">
                    {totalStock.toLocaleString('es-HN')}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {categoryBreakdown.length} {categoryBreakdown.length === 1 ? 'cat.' : 'cats.'}
                  </span>
                </div>
              )}
            </div>

            {/* Right: Interactive Category Breakdown Legend */}
            <div className="md:col-span-6 max-h-[265px] overflow-y-auto scroll-container pr-1 space-y-2">
              {categoryBreakdown.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs font-medium">
                  No hay productos registrados en el inventario.
                </div>
              ) : (
                categoryBreakdown.map((cat) => (
                  <div
                    key={cat.name}
                    className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-3 h-3 rounded-full shrink-0 ${cat.bgClass} shadow-2xs`} />
                        <span className="font-extrabold text-slate-800 dark:text-slate-100 truncate">
                          {cat.name}
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                          ({cat.models} {cat.models === 1 ? 'mod.' : 'mods.'})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <span className="font-black text-slate-900 dark:text-white">
                          {cat.stock.toLocaleString('es-HN')} u.
                        </span>
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          {cat.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </div>

                    <svg
                      className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 mt-1.5 overflow-hidden"
                      viewBox="0 0 100 6"
                      preserveAspectRatio="none"
                    >
                      <rect
                        x="0"
                        y="0"
                        width={Math.max(2, Math.min(100, cat.percentage))}
                        height="6"
                        rx="3"
                        fill={cat.color}
                      />
                    </svg>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Low Stock Alerts (1 Col) */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col max-h-[400px]">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <Bell className="w-5 h-5 text-orange-500 animate-pulse" />
            <span>Productos por Agotarse</span>
          </h3>
          <div className="flex-1 overflow-y-auto space-y-3 pr-2 no-scrollbar">
            {isLoading ? (
              <DashboardLowStockSkeleton count={4} />
            ) : lowStockItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 dark:text-slate-500 py-10">
                <ShieldCheck className="w-12 h-12 text-emerald-400/60 mb-3" />
                <p className="text-sm font-medium text-center">
                  Todo el stock está en<br />niveles óptimos.
                </p>
              </div>
            ) : (
              lowStockItems.map((item) => {
                const isZero = item.stock <= 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => onFilterInventoryByCode(item.code)}
                    className="flex items-center p-3 bg-white dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.05)] hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
                    title="Ver en inventario"
                  >
                    <div className="w-8 h-8 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-sm mr-3 shrink-0">
                      {isZero ? (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-orange-500" />
                      )}
                    </div>
                    <div className="overflow-hidden flex-1 mr-2">
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate" title={item.name}>
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-400 font-mono">
                        Cód: {item.code} {item.size ? `· Talla: ${item.size}` : ''}
                      </p>
                    </div>
                    <div>
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                          isZero ? 'bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900' : 'bg-orange-100 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-900'
                        }`}
                      >
                        {item.stock} unids
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Top Más Vendidos y Artículos Estancados */}
      {!isLoading && (
        <ProductRotationPanel
          inventory={inventory}
          sales={sales}
          canViewCosts={canViewCosts}
          onFilterInventoryByCode={onFilterInventoryByCode}
        />
      )}

      {/* Historial de Auditorías Recientes */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 p-6 flex flex-col">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">
            Historial de Auditorías
          </h3>
          <button
            onClick={onNavigateToAudit}
            className="text-sm font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
          >
            <span>Ver Módulo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {auditHistory.length === 0 ? (
          <div className="text-center text-slate-400 dark:text-slate-500 py-10 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl">
            <FileSignature className="w-10 h-10 mb-3 opacity-30 mx-auto" />
            <p className="text-sm font-medium">Aún no se han realizado auditorías.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...auditHistory]
              .reverse()
              .slice(0, 6)
              .map((audit) => (
                <div
                  key={audit.id}
                  className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-800/60 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-bold text-slate-800 dark:text-slate-200 text-sm flex items-center gap-1.5">
                        <FileSignature className="w-4 h-4 text-blue-500" />
                        <span>Cierre Audit.</span>
                      </p>
                      <p className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">
                        {audit.date}
                      </p>
                    </div>
                    <span className="bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold px-2 py-1 rounded border border-emerald-200 dark:border-emerald-800">
                      Aplicada
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-t border-slate-50 dark:border-slate-700/60 pt-3">
                    <div className="text-center bg-emerald-50/50 dark:bg-emerald-950/40 rounded py-1.5 border border-emerald-100 dark:border-emerald-900/30">
                      <p className="text-xs text-slate-500 mb-0.5 flex justify-center">
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      </p>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{audit.match}</p>
                    </div>
                    <div className="text-center bg-red-50/50 dark:bg-red-950/40 rounded py-1.5 border border-red-100 dark:border-red-900/30">
                      <p className="text-xs text-slate-500 mb-0.5 flex justify-center">
                        <ArrowDown className="w-3.5 h-3.5 text-red-500" />
                      </p>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{audit.missing}</p>
                    </div>
                    <div className="text-center bg-orange-50/50 dark:bg-orange-950/40 rounded py-1.5 border border-orange-100 dark:border-orange-900/30">
                      <p className="text-xs text-slate-500 mb-0.5 flex justify-center">
                        <ArrowUp className="w-3.5 h-3.5 text-orange-500" />
                      </p>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{audit.extra}</p>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
};
