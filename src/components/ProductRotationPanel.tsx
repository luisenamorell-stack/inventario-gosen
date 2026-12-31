import React, { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  Trophy,
  Flame,
  Snowflake,
  TrendingUp,
  Search,
  Download,
  Package,
  Clock,
  ArrowUpRight,
  BarChart3,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Product, SaleRecord } from '../types';
import { AdaptiveImage } from './AdaptiveImage';

interface ProductRotationPanelProps {
  inventory: Product[];
  sales: SaleRecord[];
  canViewCosts?: boolean;
  onFilterInventoryByCode: (code: string) => void;
}

type RotationPeriod = '7d' | '30d' | '90d' | 'month' | 'all';
type RotationView = 'both' | 'top' | 'stagnant';
type TopSortBy = 'units' | 'revenue' | 'profit';
type StagnantSortBy = 'days' | 'stock' | 'value';

interface AggregatedSoldItem {
  key: string;
  productId?: string;
  code: string;
  name: string;
  category: string;
  img?: string;
  img2?: string;
  unitsSold: number;
  revenue: number;
  costTotal: number;
  profit: number;
  transactions: number;
  currentStock: number | null;
  unitPrice: number;
  lastSaleTs: number;
  inInventory: boolean;
}

interface StagnantItem {
  product: Product;
  stock: number;
  retailPrice: number;
  stockCostValue: number;
  stockRetailValue: number;
  lastSaleTs: number | null;
  daysSinceLastSale: number | null;
  allTimeUnitsSold: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function normalizeKey(value?: string): string {
  return String(value || '').trim().toLowerCase();
}

function getEffectiveRetailPrice(product: Product): number {
  const price = Number(product.price) || 0;
  const discount = Math.min(price, Math.max(0, Number(product.discount) || 0));
  return Math.max(0, price - discount);
}

function formatCurrency(value: number): string {
  return `L ${value.toLocaleString('es-HN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateShort(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleDateString('es-HN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const ProductRotationPanel: React.FC<ProductRotationPanelProps> = ({
  inventory,
  sales,
  canViewCosts = true,
  onFilterInventoryByCode,
}) => {
  const [period, setPeriod] = useState<RotationPeriod>('30d');
  const [viewMode, setViewMode] = useState<RotationView>('both');
  const [topLimit, setTopLimit] = useState<number>(10);
  const [topSortBy, setTopSortBy] = useState<TopSortBy>('units');
  const [stagnantSortBy, setStagnantSortBy] = useState<StagnantSortBy>('days');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const topChartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const topChartInstanceRef = useRef<Chart | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const [tabsCanScrollLeft, setTabsCanScrollLeft] = useState(false);
  const [tabsCanScrollRight, setTabsCanScrollRight] = useState(false);

  const updateTabsScrollState = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    setTabsCanScrollLeft(el.scrollLeft > 2);
    setTabsCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    updateTabsScrollState();
    const el = tabsScrollRef.current;
    if (!el) return;
    const handleResize = () => updateTabsScrollState();
    window.addEventListener('resize', handleResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      if (ro) ro.disconnect();
    };
  }, [inventory.length, sales.length, viewMode]);

  const scrollTabsBy = (delta: number) => {
    const el = tabsScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const effectiveTopSort: TopSortBy =
    !canViewCosts && topSortBy === 'profit' ? 'units' : topSortBy;

  const {
    categories,
    topItems,
    allSoldUnits,
    soldProductModelsCount,
    stagnantItems,
    allStagnantCount,
    totalStagnantUnits,
    totalStagnantCapital,
    periodLabel,
    championItem,
  } = useMemo(() => {
    const now = Date.now();
    const nowDate = new Date(now);
    const startOfMonth = new Date(nowDate.getFullYear(), nowDate.getMonth(), 1).getTime();

    let periodStart = 0;
    let label = 'Histórico completo';
    if (period === '7d') {
      periodStart = now - 7 * MS_PER_DAY;
      label = 'Últimos 7 días';
    } else if (period === '30d') {
      periodStart = now - 30 * MS_PER_DAY;
      label = 'Últimos 30 días';
    } else if (period === '90d') {
      periodStart = now - 90 * MS_PER_DAY;
      label = 'Últimos 90 días';
    } else if (period === 'month') {
      periodStart = startOfMonth;
      label = 'Este mes';
    }

    // Build fast lookups for inventory matching
    const productById = new Map<string, Product>();
    const productByCode = new Map<string, Product>();
    const productByName = new Map<string, Product>();
    const categorySet = new Set<string>();

    inventory.forEach((product) => {
      const cat = (product.category || 'Otros').trim() || 'Otros';
      categorySet.add(cat);
      if (product.id) productById.set(product.id, product);
      const codeKey = normalizeKey(product.code);
      if (codeKey && !productByCode.has(codeKey)) {
        productByCode.set(codeKey, product);
      }
      const nameKey = normalizeKey(product.name);
      if (nameKey && !productByName.has(nameKey)) {
        productByName.set(nameKey, product);
      }
    });

    const resolveProduct = (productId?: string, code?: string, name?: string): Product | undefined => {
      if (productId && productById.has(productId)) return productById.get(productId);
      const codeKey = normalizeKey(code);
      if (codeKey && productByCode.has(codeKey)) return productByCode.get(codeKey);
      const nameKey = normalizeKey(name);
      if (nameKey && productByName.has(nameKey)) return productByName.get(nameKey);
      return undefined;
    };

    const getMatchKey = (matched: Product | undefined, code?: string, name?: string, productId?: string): string => {
      if (matched?.id) return `prod:${matched.id}`;
      const codeKey = normalizeKey(code);
      if (codeKey) return `code:${codeKey}`;
      if (productId) return `id:${productId}`;
      return `name:${normalizeKey(name) || 'sin-nombre'}`;
    };

    const periodSoldMap = new Map<string, AggregatedSoldItem>();
    const allTimeLastSaleMap = new Map<string, number>();
    const allTimeUnitsMap = new Map<string, number>();
    const periodSoldProductIds = new Set<string>();

    sales.forEach((sale) => {
      if (sale.status !== 'completed') return;
      const ts = Number(sale.timestamp) || 0;
      const inSelectedPeriod = period === 'all' || ts >= periodStart;
      const seenKeysInSale = new Set<string>();

      (sale.items || []).forEach((it) => {
        const qty = Number(it.quantity) || 0;
        if (qty <= 0) return;

        const matched = resolveProduct(it.productId, it.code, it.name);
        const key = getMatchKey(matched, it.code, it.name, it.productId);

        const prevLastTs = allTimeLastSaleMap.get(key) || 0;
        if (ts > prevLastTs) {
          allTimeLastSaleMap.set(key, ts);
        }
        allTimeUnitsMap.set(key, (allTimeUnitsMap.get(key) || 0) + qty);

        if (!inSelectedPeriod) return;

        if (matched?.id) {
          periodSoldProductIds.add(matched.id);
        }

        const cat = ((matched?.category || it.category || 'Otros').trim() || 'Otros');
        categorySet.add(cat);

        const unitPrice = Number(it.price) || (matched ? getEffectiveRetailPrice(matched) : 0);
        const lineRevenue =
          Number.isFinite(Number(it.subtotal)) && Number(it.subtotal) > 0
            ? Number(it.subtotal)
            : unitPrice * qty;
        const unitCost = Number(it.cost) || Number(matched?.cost) || 0;
        const lineCost = unitCost * qty;

        const existing = periodSoldMap.get(key);
        if (existing) {
          existing.unitsSold += qty;
          existing.revenue += lineRevenue;
          existing.costTotal += lineCost;
          existing.profit = existing.revenue - existing.costTotal;
          if (!seenKeysInSale.has(key)) {
            existing.transactions += 1;
            seenKeysInSale.add(key);
          }
          if (ts > existing.lastSaleTs) {
            existing.lastSaleTs = ts;
          }
        } else {
          seenKeysInSale.add(key);
          periodSoldMap.set(key, {
            key,
            productId: matched?.id || it.productId,
            code: (matched?.code || it.code || '—').trim(),
            name: (matched?.name || it.name || 'Producto sin nombre').trim(),
            category: cat,
            img: matched?.img,
            img2: matched?.img2,
            unitsSold: qty,
            revenue: lineRevenue,
            costTotal: lineCost,
            profit: lineRevenue - lineCost,
            transactions: 1,
            currentStock: matched ? Number(matched.stock) || 0 : null,
            unitPrice: matched ? getEffectiveRetailPrice(matched) : unitPrice,
            lastSaleTs: ts,
            inInventory: Boolean(matched),
          });
        }
      });
    });

    const queryLower = searchQuery.trim().toLowerCase();
    const matchesFilters = (name: string, code: string, category: string) => {
      if (selectedCategory !== 'all' && category !== selectedCategory) return false;
      if (queryLower) {
        return (
          name.toLowerCase().includes(queryLower) ||
          code.toLowerCase().includes(queryLower)
        );
      }
      return true;
    };

    const allSoldList = Array.from(periodSoldMap.values()).filter((item) =>
      matchesFilters(item.name, item.code, item.category)
    );

    allSoldList.sort((a, b) => {
      if (effectiveTopSort === 'revenue') {
        return b.revenue - a.revenue || b.unitsSold - a.unitsSold;
      }
      if (effectiveTopSort === 'profit') {
        return b.profit - a.profit || b.unitsSold - a.unitsSold;
      }
      return b.unitsSold - a.unitsSold || b.revenue - a.revenue;
    });

    const soldUnitsSum = allSoldList.reduce((acc, item) => acc + item.unitsSold, 0);

    // Stagnant items: currently in inventory with stock > 0 and ZERO sales in the selected period
    const rawStagnant: StagnantItem[] = [];
    inventory.forEach((product) => {
      const stock = Number(product.stock) || 0;
      if (stock <= 0) return;
      if (periodSoldProductIds.has(product.id)) return;

      const cat = (product.category || 'Otros').trim() || 'Otros';
      if (!matchesFilters(product.name || '', product.code || '', cat)) return;

      const lookupKey = `prod:${product.id}`;
      const lastTs = allTimeLastSaleMap.get(lookupKey) || 0;
      const daysIdle = lastTs > 0 ? Math.max(0, Math.floor((now - lastTs) / MS_PER_DAY)) : null;
      const retailPrice = getEffectiveRetailPrice(product);
      const unitCost = Number(product.cost) || 0;

      rawStagnant.push({
        product,
        stock,
        retailPrice,
        stockCostValue: stock * unitCost,
        stockRetailValue: stock * retailPrice,
        lastSaleTs: lastTs > 0 ? lastTs : null,
        daysSinceLastSale: daysIdle,
        allTimeUnitsSold: allTimeUnitsMap.get(lookupKey) || 0,
      });
    });

    rawStagnant.sort((a, b) => {
      if (stagnantSortBy === 'stock') {
        return b.stock - a.stock || b.stockRetailValue - a.stockRetailValue;
      }
      if (stagnantSortBy === 'value') {
        const valA = canViewCosts ? a.stockCostValue : a.stockRetailValue;
        const valB = canViewCosts ? b.stockCostValue : b.stockRetailValue;
        return valB - valA || b.stock - a.stock;
      }
      // 'days': "Nunca vendido" first, then most days idle, then highest stock value
      if (a.daysSinceLastSale === null && b.daysSinceLastSale !== null) return -1;
      if (b.daysSinceLastSale === null && a.daysSinceLastSale !== null) return 1;
      const daysA = a.daysSinceLastSale ?? Number.MAX_SAFE_INTEGER;
      const daysB = b.daysSinceLastSale ?? Number.MAX_SAFE_INTEGER;
      return daysB - daysA || b.stock - a.stock;
    });

    const stagnantUnitsSum = rawStagnant.reduce((acc, item) => acc + item.stock, 0);
    const stagnantCapitalSum = rawStagnant.reduce(
      (acc, item) => acc + (canViewCosts ? item.stockCostValue : item.stockRetailValue),
      0
    );

    const sortedCategories = Array.from(categorySet).sort((a, b) => a.localeCompare(b, 'es'));

    return {
      categories: sortedCategories,
      topItems: topLimit === 0 ? allSoldList : allSoldList.slice(0, topLimit),
      allSoldUnits: soldUnitsSum,
      soldProductModelsCount: allSoldList.length,
      stagnantItems: topLimit === 0 ? rawStagnant : rawStagnant.slice(0, topLimit),
      allStagnantCount: rawStagnant.length,
      totalStagnantUnits: stagnantUnitsSum,
      totalStagnantCapital: stagnantCapitalSum,
      periodLabel: label,
      championItem: allSoldList[0] || null,
    };
  }, [
    inventory,
    sales,
    period,
    topLimit,
    effectiveTopSort,
    stagnantSortBy,
    selectedCategory,
    searchQuery,
    canViewCosts,
  ]);

  // Horizontal bar chart for Top 10 best sellers
  useEffect(() => {
    if (!topChartCanvasRef.current) return;
    if (topChartInstanceRef.current) {
      topChartInstanceRef.current.destroy();
      topChartInstanceRef.current = null;
    }

    const chartSlice = topItems.slice(0, 10);
    if (chartSlice.length === 0) return;

    const isDark =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const tickColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.22)';

    const labels = chartSlice.map((it) => {
      const shortName = it.name.length > 26 ? `${it.name.slice(0, 24)}…` : it.name;
      return `${it.code} · ${shortName}`;
    });
    const values = chartSlice.map((it) => {
      if (effectiveTopSort === 'revenue') return Number(it.revenue.toFixed(2));
      if (effectiveTopSort === 'profit') return Number(it.profit.toFixed(2));
      return it.unitsSold;
    });

    const barColors = chartSlice.map((_, idx) => {
      if (idx === 0) return '#059669';
      if (idx === 1) return '#10b981';
      if (idx === 2) return '#34d399';
      return '#6ee7b7';
    });

    topChartInstanceRef.current = new Chart(topChartCanvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label:
              effectiveTopSort === 'revenue'
                ? 'Ingresos (L)'
                : effectiveTopSort === 'profit'
                ? 'Ganancia (L)'
                : 'Unidades vendidas',
            data: values,
            backgroundColor: barColors,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => {
                const raw = Number(ctx.raw) || 0;
                if (effectiveTopSort === 'units') {
                  return ` ${raw.toLocaleString('es-HN')} unids vendidas`;
                }
                return ` ${formatCurrency(raw)}`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: gridColor },
            ticks: { color: tickColor, font: { size: 11, weight: 'bold' } },
          },
          y: {
            grid: { display: false },
            ticks: { color: tickColor, font: { size: 11, weight: 'bold' } },
          },
        },
      },
    });

    return () => {
      if (topChartInstanceRef.current) {
        topChartInstanceRef.current.destroy();
        topChartInstanceRef.current = null;
      }
    };
  }, [topItems, effectiveTopSort, viewMode]);

  const handleExportCsv = () => {
    const headers = canViewCosts
      ? [
          'Tipo',
          'Ranking',
          'Codigo',
          'Articulo',
          'Categoria',
          'Unidades Vendidas',
          'Stock Actual',
          'Ingresos (L)',
          'Ganancia Est. (L)',
          'Capital Estancado (L)',
          'Ultima Venta',
          'Dias Sin Venta',
        ]
      : [
          'Tipo',
          'Ranking',
          'Codigo',
          'Articulo',
          'Categoria',
          'Unidades Vendidas',
          'Stock Actual',
          'Ingresos (L)',
          'Valor en Stock (L)',
          'Ultima Venta',
          'Dias Sin Venta',
        ];

    const rows: string[] = [headers.map(escapeCsvCell).join(',')];

    if (viewMode === 'both' || viewMode === 'top') {
      topItems.forEach((item, idx) => {
        const cols = canViewCosts
          ? [
              'TOP_MAS_VENDIDO',
              idx + 1,
              item.code,
              item.name,
              item.category,
              item.unitsSold,
              item.currentStock ?? '',
              item.revenue.toFixed(2),
              item.profit.toFixed(2),
              '0.00',
              formatDateShort(item.lastSaleTs),
              item.lastSaleTs > 0
                ? Math.max(0, Math.floor((Date.now() - item.lastSaleTs) / MS_PER_DAY))
                : '',
            ]
          : [
              'TOP_MAS_VENDIDO',
              idx + 1,
              item.code,
              item.name,
              item.category,
              item.unitsSold,
              item.currentStock ?? '',
              item.revenue.toFixed(2),
              '',
              formatDateShort(item.lastSaleTs),
              item.lastSaleTs > 0
                ? Math.max(0, Math.floor((Date.now() - item.lastSaleTs) / MS_PER_DAY))
                : '',
            ];
        rows.push(cols.map(escapeCsvCell).join(','));
      });
    }

    if (viewMode === 'both' || viewMode === 'stagnant') {
      stagnantItems.forEach((item, idx) => {
        const cols = canViewCosts
          ? [
              'ESTANCADO',
              idx + 1,
              item.product.code,
              item.product.name,
              item.product.category || 'Otros',
              0,
              item.stock,
              '0.00',
              '0.00',
              item.stockCostValue.toFixed(2),
              item.lastSaleTs ? formatDateShort(item.lastSaleTs) : 'Nunca vendido',
              item.daysSinceLastSale ?? 'Sin ventas',
            ]
          : [
              'ESTANCADO',
              idx + 1,
              item.product.code,
              item.product.name,
              item.product.category || 'Otros',
              0,
              item.stock,
              '0.00',
              item.stockRetailValue.toFixed(2),
              item.lastSaleTs ? formatDateShort(item.lastSaleTs) : 'Nunca vendido',
              item.daysSinceLastSale ?? 'Sin ventas',
            ];
        rows.push(cols.map(escapeCsvCell).join(','));
      });
    }

    const csvContent = `\uFEFF${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rotacion-articulos-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 flex items-center justify-center font-black text-xs shrink-0">
          #1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 flex items-center justify-center font-black text-xs shrink-0">
          #2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="w-7 h-7 rounded-lg bg-orange-100 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300 border border-orange-300 dark:border-orange-700 flex items-center justify-center font-black text-xs shrink-0">
          #3
        </span>
      );
    }
    return (
      <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-xs shrink-0 tabular-nums">
        {rank}
      </span>
    );
  };

  const maxTopUnits = topItems[0]?.unitsSold || 1;
  const maxTopMetric =
    effectiveTopSort === 'revenue'
      ? topItems[0]?.revenue || 1
      : effectiveTopSort === 'profit'
      ? Math.max(1, topItems[0]?.profit || 1)
      : maxTopUnits;

  return (
    <section
      id="rotacion-articulos"
      className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 p-4 sm:p-6 mb-8 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-800 dark:text-white tracking-tight">
              Top Más Vendidos y Artículos Estancados
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Analiza qué productos mueven tu tienda y cuáles llevan tiempo sin venderse ({periodLabel}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period selector */}
          <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            {(
              [
                { key: '7d', label: '7 días' },
                { key: '30d', label: '30 días' },
                { key: '90d', label: '90 días' },
                { key: 'month', label: 'Mes' },
                { key: 'all', label: 'Todo' },
              ] as Array<{ key: RotationPeriod; label: string }>
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  period === opt.key
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={topItems.length === 0 && stagnantItems.length === 0}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Descargar reporte en CSV compatible con Excel"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <span>Unidades Vendidas</span>
            <Flame className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {allSoldUnits.toLocaleString('es-HN')}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            En {soldProductModelsCount} {soldProductModelsCount === 1 ? 'artículo' : 'artículos'} distintos
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <span>Líder en Ventas</span>
            <Trophy className="w-4 h-4 shrink-0" />
          </div>
          <p
            className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-1.5 truncate"
            title={championItem?.name || 'Sin ventas en el período'}
          >
            {championItem ? championItem.name : 'Sin ventas'}
          </p>
          <p className="text-[11px] text-amber-700/90 dark:text-amber-300/80 mt-0.5 font-semibold tabular-nums">
            {championItem
              ? `${championItem.unitsSold.toLocaleString('es-HN')} u. · ${formatCurrency(championItem.revenue)}`
              : 'Cambia el rango de fechas'}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
            <span>Estancados</span>
            <Snowflake className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {allStagnantCount.toLocaleString('es-HN')}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {totalStagnantUnits.toLocaleString('es-HN')} unids con stock sin venta
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            <span>{canViewCosts ? 'Capital Estancado' : 'Valor Estancado'}</span>
            <Clock className="w-4 h-4 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1 truncate tabular-nums">
            {formatCurrency(totalStagnantCapital)}
          </p>
          <p className="text-[11px] text-rose-600/80 dark:text-rose-300/80 mt-0.5">
            {canViewCosts ? 'Dinero invertido sin movimiento' : 'Precio de venta sin movimiento'}
          </p>
        </div>
      </div>

      {/* View Mode Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
        <div className="relative flex items-center gap-1 min-w-0 max-w-full">
          {tabsCanScrollLeft && (
            <button
              type="button"
              onClick={() => scrollTabsBy(-180)}
              aria-label="Desplazar opciones a la izquierda"
              className="shrink-0 w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <div
            ref={tabsScrollRef}
            onScroll={updateTabsScrollState}
            className="flex items-center border-b border-slate-200 dark:border-slate-700 gap-1 overflow-x-auto scroll-smooth min-w-0 flex-1 pb-0.5 [scrollbar-width:thin] [scrollbar-color:#94a3b8_transparent]"
          >
            {(
              [
                { key: 'both', label: 'Comparativa', icon: Layers },
                { key: 'top', label: `Top Vendidos (${soldProductModelsCount})`, icon: TrendingUp },
                { key: 'stagnant', label: `Estancados (${allStagnantCount})`, icon: Snowflake },
              ] as Array<{ key: RotationView; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = viewMode === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={(e) => {
                    setViewMode(tab.key);
                    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
                  }}
                  className={`px-3 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? tab.key === 'stagnant'
                        ? 'border-sky-600 text-sky-700 dark:text-sky-400'
                        : 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {tabsCanScrollRight && (
            <button
              type="button"
              onClick={() => scrollTabsBy(180)}
              aria-label="Desplazar opciones a la derecha"
              className="shrink-0 w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Search */}
          <div className="relative flex-1 sm:flex-initial min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar código o nombre..."
              className="w-full sm:w-48 pl-8 pr-3 py-1.5 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          {/* Category filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
            aria-label="Filtrar por categoría"
          >
            <option value="all">Todas las categorías</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Limit selector */}
          <select
            value={topLimit}
            onChange={(e) => setTopLimit(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
            aria-label="Cantidad de resultados"
          >
            <option value={10}>Top 10</option>
            <option value={20}>Top 20</option>
            <option value={50}>Top 50</option>
            <option value={0}>Todos</option>
          </select>
        </div>
      </div>

      {/* Horizontal Bar Chart for Top Best Sellers (shown in Top & Comparativa when data exists) */}
      {(viewMode === 'top' || viewMode === 'both') && topItems.length > 0 && (
        <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <span>Ranking Visual — Top {Math.min(10, topItems.length)} Más Vendidos</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-bold">
              <span className="text-slate-400 mr-1">Ordenar por:</span>
              <button
                type="button"
                onClick={() => setTopSortBy('units')}
                className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  effectiveTopSort === 'units'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Unidades
              </button>
              <button
                type="button"
                onClick={() => setTopSortBy('revenue')}
                className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  effectiveTopSort === 'revenue'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                Ingresos
              </button>
              {canViewCosts && (
                <button
                  type="button"
                  onClick={() => setTopSortBy('profit')}
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    effectiveTopSort === 'profit'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Ganancia
                </button>
              )}
            </div>
          </div>

          <div
            className="w-full relative"
            style={{ height: `${Math.max(190, Math.min(10, topItems.length) * 32)}px` }}
          >
            <canvas ref={topChartCanvasRef} />
          </div>
        </div>
      )}

      {/* Lists Grid */}
      <div
        className={`grid gap-5 ${
          viewMode === 'both' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* TOP BEST SELLERS */}
        {(viewMode === 'both' || viewMode === 'top') && (
          <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-emerald-50/70 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-emerald-600 shrink-0" />
                <h4 className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200 uppercase tracking-wide">
                  Top Artículos Más Vendidos
                </h4>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {topItems.length} {topItems.length === 1 ? 'artículo' : 'artículos'}
              </span>
            </div>

            {topItems.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400 dark:text-slate-500">
                <Flame className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p className="text-sm font-semibold">No hay ventas en este período.</p>
                <p className="text-xs mt-1">
                  Prueba ampliando el rango de fechas a 90 días o Todo.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto scroll-container">
                {topItems.map((item, index) => {
                  const rank = index + 1;
                  const metricValue =
                    effectiveTopSort === 'revenue'
                      ? item.revenue
                      : effectiveTopSort === 'profit'
                      ? item.profit
                      : item.unitsSold;
                  const barPct = Math.max(4, Math.min(100, (metricValue / maxTopMetric) * 100));
                  const sharePct =
                    allSoldUnits > 0 ? (item.unitsSold / allSoldUnits) * 100 : 0;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        if (item.code && item.code !== '—') {
                          onFilterInventoryByCode(item.code);
                        }
                      }}
                      className="w-full text-left p-3 sm:p-3.5 hover:bg-emerald-50/40 dark:hover:bg-slate-800/60 transition-colors flex items-center gap-3 cursor-pointer"
                      title="Ver artículo en inventario"
                    >
                      {renderRankBadge(rank)}

                      <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 bg-slate-50 dark:bg-slate-800">
                        <AdaptiveImage
                          src={item.img}
                          secondarySrc={item.img2}
                          alt={item.name}
                          compactGalleryControls
                          fallback={
                            <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-slate-600">
                              <Package className="w-5 h-5" />
                            </div>
                          }
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              {item.code} · {item.category}
                              {item.currentStock !== null
                                ? ` · Stock: ${item.currentStock}`
                                : ' · Fuera de inv.'}
                            </p>
                          </div>

                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-400">
                              {item.unitsSold.toLocaleString('es-HN')} u.
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {formatCurrency(item.revenue)}
                            </p>
                          </div>
                        </div>

                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0 tabular-nums">
                            {sharePct.toFixed(1)}%
                          </span>
                          {canViewCosts && (
                            <span className="hidden sm:inline text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                              +{formatCurrency(item.profit)}
                            </span>
                          )}
                        </div>
                      </div>

                      <ArrowUpRight className="w-4 h-4 text-slate-300 shrink-0 hidden sm:block" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STAGNANT / SLOW-MOVING ITEMS */}
        {(viewMode === 'both' || viewMode === 'stagnant') && (
          <div className="rounded-2xl border border-sky-200/70 dark:border-sky-900/50 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
            <div className="px-4 py-3 bg-sky-50/70 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Snowflake className="w-4 h-4 text-sky-600 shrink-0" />
                <h4 className="text-xs sm:text-sm font-black text-sky-900 dark:text-sky-200 uppercase tracking-wide">
                  Artículos Estancados (0 ventas)
                </h4>
              </div>

              <div className="flex items-center gap-1 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setStagnantSortBy('days')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    stagnantSortBy === 'days'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Más tiempo
                </button>
                <button
                  type="button"
                  onClick={() => setStagnantSortBy('stock')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    stagnantSortBy === 'stock'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Más stock
                </button>
                <button
                  type="button"
                  onClick={() => setStagnantSortBy('value')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    stagnantSortBy === 'value'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {canViewCosts ? 'Capital' : 'Valor'}
                </button>
              </div>
            </div>

            {stagnantItems.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400 dark:text-slate-500">
                <TrendingUp className="w-10 h-10 mx-auto mb-2 text-emerald-400/60" />
                <p className="text-sm font-semibold">¡Excelente rotación!</p>
                <p className="text-xs mt-1">
                  No hay artículos con stock sin movimiento en este período.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto scroll-container">
                {stagnantItems.map((entry) => {
                  const { product, stock, daysSinceLastSale, lastSaleTs } = entry;
                  const valueShown = canViewCosts
                    ? entry.stockCostValue
                    : entry.stockRetailValue;
                  const isNeverSold = daysSinceLastSale === null;

                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => onFilterInventoryByCode(product.code)}
                      className="w-full text-left p-3 sm:p-3.5 hover:bg-sky-50/40 dark:hover:bg-slate-800/60 transition-colors flex items-center gap-3 cursor-pointer"
                      title="Abrir en inventario para aplicar descuento o revisar precio"
                    >
                      <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 bg-slate-50 dark:bg-slate-800">
                        <AdaptiveImage
                          src={product.img}
                          secondarySrc={product.img2}
                          alt={product.name}
                          compactGalleryControls
                          fallback={
                            <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-slate-600">
                              <Package className="w-5 h-5" />
                            </div>
                          }
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              {product.code} · {product.category || 'Otros'}
                            </p>
                          </div>

                          <div className="text-right shrink-0 tabular-nums">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-black border ${
                                isNeverSold
                                  ? 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                              }`}
                            >
                              {isNeverSold ? 'Nunca vendido' : `${daysSinceLastSale} d. sin venta`}
                            </span>
                          </div>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            Stock: <strong className="text-slate-700 dark:text-slate-200">{stock}</strong>
                            {lastSaleTs ? ` · Última: ${formatDateShort(lastSaleTs)}` : ''}
                          </span>
                          <span className="font-bold text-rose-600 dark:text-rose-400">
                            {canViewCosts ? 'Inmov.: ' : 'Valor: '}
                            {formatCurrency(valueShown)}
                          </span>
                        </div>
                      </div>

                      <ArrowUpRight className="w-4 h-4 text-slate-300 shrink-0 hidden sm:block" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
