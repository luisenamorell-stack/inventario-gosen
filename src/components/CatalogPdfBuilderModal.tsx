import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Printer,
  FileDown,
  LayoutGrid,
  List,
  Search,
  Check,
  Loader2,
  BookOpen,
  SlidersHorizontal,
  Eye,
  Tag,
  Star,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Product, StoreSettings } from '../types';
import {
  CatalogLayoutMode,
  CatalogPdfOptions,
  CatalogSortMode,
  computeCatalogPricing,
  downloadProductCatalogPdf,
  extractCatalogCategories,
  groupProductsByCategory,
  printProductCatalog,
} from '../utils/catalogPdfService';
import { formatCurrencyL } from '../utils/printPdfService';
import { getProductColors } from '../utils/productColorUtils';
import { cleanCategoryName } from '../utils/productSearch';
import { AdaptiveImage } from './AdaptiveImage';
import {
  fetchPublicProductImagesByDocId,
  getCachedPublicProductImages,
} from '../firebase/firestoreService';

const CatalogPdfPreviewThumb: React.FC<{
  product: Product;
  companyId?: string;
  initials: string;
}> = React.memo(({ product, companyId, initials }) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const effectiveCompanyId = product.companyId || companyId;
  const cached = getCachedPublicProductImages(product.id || '', effectiveCompanyId, product.code);
  const [resolvedImg, setResolvedImg] = useState<string>(
    (product.img || '').trim() || cached?.img || ''
  );
  const [resolvedImg2, setResolvedImg2] = useState<string | undefined>(
    (product.img2 || '').trim() || cached?.img2 || undefined
  );

  useEffect(() => {
    const p1 = (product.img || '').trim();
    const p2 = (product.img2 || '').trim() || undefined;
    if (p1 || p2) {
      setResolvedImg(p1);
      setResolvedImg2(p2);
      return;
    }
    const mem = getCachedPublicProductImages(product.id || '', effectiveCompanyId, product.code);
    if (mem && (mem.img || mem.img2)) {
      setResolvedImg(mem.img || '');
      setResolvedImg2(mem.img2);
      return;
    }
    if (!product.id && !product.code) return;

    let cancelled = false;
    let started = false;
    const triggerLoad = () => {
      if (started || cancelled) return;
      started = true;
      fetchPublicProductImagesByDocId(product.id || '', effectiveCompanyId, product.code).then(
        (res) => {
          if (cancelled || !res) return;
          if (res.img || res.img2) {
            setResolvedImg(res.img || '');
            setResolvedImg2(res.img2);
          }
        }
      );
    };

    const el = containerRef.current;
    if (el && typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            obs.disconnect();
            triggerLoad();
          }
        },
        { rootMargin: '200px 0px' }
      );
      obs.observe(el);
      return () => {
        cancelled = true;
        obs.disconnect();
      };
    }

    triggerLoad();
    return () => {
      cancelled = true;
    };
  }, [product.id, product.code, effectiveCompanyId, product.img, product.img2]);

  return (
    <div
      ref={containerRef}
      className="aspect-[4/3] bg-slate-50 border-b border-slate-100 flex items-center justify-center p-2.5 overflow-hidden"
    >
      <AdaptiveImage
        src={resolvedImg}
        secondarySrc={resolvedImg2}
        alt={product.name}
        variant="product"
        compactGalleryControls
        fallback={
          <div className="w-12 h-12 rounded-lg bg-slate-200 text-slate-600 font-bold text-sm flex items-center justify-center">
            {initials || 'AR'}
          </div>
        }
      />
    </div>
  );
});

interface CatalogPdfBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: Product[];
  storeSettings?: StoreSettings;
  initialCategory?: string;
  showToast?: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const PREVIEW_ITEM_CAP = 60;
const PICKER_VISIBLE_CAP = 120;

export const CatalogPdfBuilderModal: React.FC<CatalogPdfBuilderModalProps> = ({
  isOpen,
  onClose,
  inventory,
  storeSettings,
  initialCategory,
  showToast,
}) => {
  const effectiveSettings: StoreSettings = storeSettings || { storeName: 'Mi Tienda' };

  const hasAnyCreditPrices = useMemo(
    () => inventory.some((p) => (Number(p.creditPrice) || 0) > 0),
    [inventory]
  );

  const allCategories = useMemo(() => extractCatalogCategories(inventory), [inventory]);

  const [title, setTitle] = useState('Catálogo de Productos');
  const [subtitle, setSubtitle] = useState('');
  const [layout, setLayout] = useState<CatalogLayoutMode>('visual-grid');
  const [sortMode, setSortMode] = useState<CatalogSortMode>('name-asc');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [selectionMode, setSelectionMode] = useState<'all' | 'manual'>('all');
  const [includedIds, setIncludedIds] = useState<Set<string>>(() => new Set());
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [featuredIds, setFeaturedIds] = useState<Set<string>>(() => new Set());
  const [pickerExpanded, setPickerExpanded] = useState(true);

  const [showImages, setShowImages] = useState(true);
  const [showCashPrice, setShowCashPrice] = useState(true);
  const [showCreditPrice, setShowCreditPrice] = useState(hasAnyCreditPrices);
  const [showDiscountCallout, setShowDiscountCallout] = useState(true);
  const [showSku, setShowSku] = useState(true);
  const [showVariants, setShowVariants] = useState(true);
  const [showStock, setShowStock] = useState(false);
  const [showCategoryIndex, setShowCategoryIndex] = useState(true);
  const [showHeaderContact, setShowHeaderContact] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobilePane, setMobilePane] = useState<'config' | 'preview'>('config');

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<{ stage: string; percent: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setShowCreditPrice(hasAnyCreditPrices);
    if (initialCategory && initialCategory !== 'all') {
      const cleaned = cleanCategoryName(initialCategory);
      setSelectedCategories(cleaned ? [cleaned] : []);
    } else {
      setSelectedCategories([]);
    }
  }, [isOpen, initialCategory, hasAnyCreditPrices]);

  // Count how many articles have an active discount (respecting stock filter)
  const discountedTotalCount = useMemo(() => {
    return inventory.filter((p) => {
      if (onlyInStock && (Number(p.stock) || 0) <= 0) return false;
      return computeCatalogPricing(p).hasDiscount;
    }).length;
  }, [inventory, onlyInStock]);

  // All candidate articles matching category, stock, discount, and search filters (before manual include/exclude)
  const candidateProducts = useMemo(() => {
    const selectedSet = new Set(
      selectedCategories.map((c) => cleanCategoryName(c).toLowerCase()).filter(Boolean)
    );
    const q = searchQuery.trim().toLowerCase();

    return inventory
      .filter((p) => {
        if (!p) return false;
        if (onlyInStock && (Number(p.stock) || 0) <= 0) return false;
        if (onlyDiscounted && !computeCatalogPricing(p).hasDiscount) return false;
        const catKey = (cleanCategoryName(p.category) || 'General').toLowerCase();
        if (selectedSet.size > 0 && !selectedSet.has(catKey)) return false;
        if (q) {
          const hay = `${p.name || ''} ${p.code || ''} ${catKey} ${p.size || ''} ${p.color || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aFeat = featuredIds.has(a.id) ? 1 : 0;
        const bFeat = featuredIds.has(b.id) ? 1 : 0;
        if (aFeat !== bFeat) return bFeat - aFeat;
        return String(a.name || '').localeCompare(String(b.name || ''), 'es', {
          sensitivity: 'base',
        });
      });
  }, [inventory, selectedCategories, onlyInStock, onlyDiscounted, searchQuery, featuredIds]);

  const isProductIncluded = (id: string): boolean => {
    if (selectionMode === 'manual') return includedIds.has(id);
    return !excludedIds.has(id);
  };

  const toggleProductIncluded = (id: string) => {
    if (selectionMode === 'manual') {
      setIncludedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } else {
      setExcludedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }
  };

  const toggleProductFeatured = (id: string) => {
    setFeaturedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        // Ensure starred item is also included in the catalog
        if (selectionMode === 'manual') {
          setIncludedIds((inc) => {
            const copy = new Set(inc);
            copy.add(id);
            return copy;
          });
        } else {
          setExcludedIds((exc) => {
            if (!exc.has(id)) return exc;
            const copy = new Set(exc);
            copy.delete(id);
            return copy;
          });
        }
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectionMode === 'manual') {
      setIncludedIds((prev) => {
        const next = new Set(prev);
        candidateProducts.forEach((p) => next.add(p.id));
        return next;
      });
    } else {
      setExcludedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        candidateProducts.forEach((p) => next.delete(p.id));
        return next;
      });
    }
  };

  const handleClearSelection = () => {
    setSelectionMode('manual');
    setIncludedIds(new Set());
    setExcludedIds(new Set());
  };

  const handleSwitchMode = (mode: 'all' | 'offers' | 'manual') => {
    if (mode === 'all') {
      setOnlyDiscounted(false);
      setSelectionMode('all');
      setExcludedIds(new Set());
      if (title === 'Catálogo de Ofertas' || title === 'Artículos Destacados') {
        setTitle('Catálogo de Productos');
      }
    } else if (mode === 'offers') {
      setOnlyDiscounted(true);
      setSelectionMode('all');
      setExcludedIds(new Set());
      if (title === 'Catálogo de Productos' || title === 'Artículos Destacados') {
        setTitle('Catálogo de Ofertas');
      }
    } else {
      // Switching into manual mode: seed with currently featured items if any, otherwise start clean or keep selected
      setOnlyDiscounted(false);
      if (selectionMode !== 'manual') {
        if (featuredIds.size > 0) {
          setIncludedIds(new Set(featuredIds));
        } else {
          setIncludedIds(new Set());
        }
      }
      setSelectionMode('manual');
      setPickerExpanded(true);
      if (title === 'Catálogo de Productos') {
        setTitle('Artículos Destacados');
      }
    }
  };

  const activePresetTab: 'all' | 'offers' | 'manual' =
    selectionMode === 'manual' ? 'manual' : onlyDiscounted ? 'offers' : 'all';

  const options: CatalogPdfOptions = useMemo(
    () => ({
      title: title.trim() || 'Catálogo de Productos',
      subtitle: subtitle.trim() || undefined,
      layout,
      sortMode,
      selectedCategories,
      onlyInStock,
      onlyDiscounted,
      selectionMode,
      includedIds,
      excludedIds,
      featuredIds,
      showImages,
      showCashPrice,
      showCreditPrice,
      showDiscountCallout,
      showSku,
      showVariants,
      showStock,
      showCategoryIndex,
      showHeaderContact,
      searchQuery,
    }),
    [
      title,
      subtitle,
      layout,
      sortMode,
      selectedCategories,
      onlyInStock,
      onlyDiscounted,
      selectionMode,
      includedIds,
      excludedIds,
      featuredIds,
      showImages,
      showCashPrice,
      showCreditPrice,
      showDiscountCallout,
      showSku,
      showVariants,
      showStock,
      showCategoryIndex,
      showHeaderContact,
      searchQuery,
    ]
  );

  const groupedCatalog = useMemo(
    () => groupProductsByCategory(inventory, options),
    [inventory, options]
  );

  const totalSelectedProducts = useMemo(
    () => groupedCatalog.reduce((sum, g) => sum + g.products.length, 0),
    [groupedCatalog]
  );

  // Cap live DOM preview at 60 items so huge inventories stay instant & smooth
  const previewGroups = useMemo(() => {
    let remaining = PREVIEW_ITEM_CAP;
    const sliced: typeof groupedCatalog = [];
    for (const grp of groupedCatalog) {
      if (remaining <= 0) break;
      const take = grp.products.slice(0, remaining);
      if (take.length > 0) {
        sliced.push({ category: grp.category, products: take });
        remaining -= take.length;
      }
    }
    return sliced;
  }, [groupedCatalog]);

  if (!isOpen) return null;

  const toggleCategory = (catName: string) => {
    setSelectedCategories((prev) => {
      const targetKey = catName.toLowerCase();
      const exists = prev.some((c) => c.toLowerCase() === targetKey);
      if (exists) {
        return prev.filter((c) => c.toLowerCase() !== targetKey);
      }
      return [...prev, catName];
    });
  };

  const handleDownloadPdf = async () => {
    if (totalSelectedProducts === 0) {
      showToast?.('Selecciona al menos un artículo para generar el catálogo.', 'warning');
      return;
    }
    setIsGeneratingPdf(true);
    setPdfProgress({ stage: 'Iniciando generación de PDF...', percent: 5 });
    try {
      await downloadProductCatalogPdf(
        groupedCatalog,
        effectiveSettings,
        options,
        (stage, percent) => setPdfProgress({ stage, percent })
      );
      showToast?.(
        `Catálogo PDF descargado (${totalSelectedProducts} artículos en ${groupedCatalog.length} ${
          groupedCatalog.length === 1 ? 'categoría' : 'categorías'
        }).`,
        'success'
      );
    } catch (err: any) {
      console.error('Error generando catálogo PDF:', err);
      showToast?.(`No se pudo generar el PDF: ${err?.message || err}`, 'error');
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setPdfProgress(null), 600);
    }
  };

  const handlePrint = () => {
    if (totalSelectedProducts === 0) {
      showToast?.('Selecciona al menos un artículo para imprimir.', 'warning');
      return;
    }
    try {
      printProductCatalog(groupedCatalog, effectiveSettings, options);
      showToast?.('Abriendo vista de impresión del catálogo...', 'info');
    } catch (err: any) {
      console.error('Error imprimiendo catálogo:', err);
      showToast?.(`Error al abrir la impresión: ${err?.message || err}`, 'error');
    }
  };

  const accentHex =
    effectiveSettings.catalogAccentColor ||
    effectiveSettings.invoiceTemplate?.accentColor ||
    '#0f766e';

  const visiblePickerProducts = candidateProducts.slice(0, PICKER_VISIBLE_CAP);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Generador de Catálogo Imprimible y PDF"
    >
      <div className="bg-white w-full max-w-7xl h-[94vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-slate-900 shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Catálogo Imprimible y PDF
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
              <span>{totalSelectedProducts} artículos</span>
              <span aria-hidden="true">·</span>
              <span>
                {groupedCatalog.length}{' '}
                {groupedCatalog.length === 1 ? 'categoría' : 'categorías'}
              </span>
              {featuredIds.size > 0 && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span className="hidden sm:inline">{featuredIds.size} destacados</span>
                </>
              )}
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">
                {layout === 'visual-grid' ? 'Diseño con fotos' : 'Lista de precios'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              disabled={isGeneratingPdf || totalSelectedProducts === 0}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf || totalSelectedProducts === 0}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-4 h-4 shrink-0" />
              )}
              <span>{isGeneratingPdf ? 'Generando...' : 'Descargar PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress Bar when generating PDF */}
        {pdfProgress && (
          <div className="px-4 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 shrink-0">
            <div className="flex items-center justify-between text-xs text-slate-700 font-medium mb-1">
              <span>{pdfProgress.stage}</span>
              <span className="tabular-nums">{pdfProgress.percent}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-all duration-150"
                style={{ width: `${pdfProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Mobile Segmented Switcher */}
        <div className="lg:hidden px-4 py-2 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setMobilePane('config')}
              className={`min-h-[38px] text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mobilePane === 'config'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Configurar</span>
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              className={`min-h-[38px] text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mobilePane === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Vista Previa ({totalSelectedProducts})</span>
            </button>
          </div>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Configuration Sidebar */}
          <aside
            className={`${
              mobilePane === 'config' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-4 xl:col-span-4 flex-col border-r border-slate-200 bg-white overflow-y-auto p-4 sm:p-5 space-y-5`}
          >
            {/* Selection Type Preset: Completo / Ofertas / Selección Manual */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Tipo de catálogo
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('all')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    activePresetTab === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Completo
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('offers')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    activePresetTab === 'offers'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">Ofertas ({discountedTotalCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('manual')}
                  className={`min-h-[38px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    activePresetTab === 'manual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Manual
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {activePresetTab === 'manual'
                  ? 'Marca abajo solo los artículos específicos que deseas incluir en tu folleto.'
                  : activePresetTab === 'offers'
                  ? 'Muestra únicamente artículos que tienen descuento activo.'
                  : 'Incluye todo el inventario filtrado; puedes desmarcar artículos puntuales abajo.'}
              </p>
            </div>

            {/* Format Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Diseño de página
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLayout('visual-grid')}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    layout === 'visual-grid'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>Con Fotos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('price-list')}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    layout === 'price-list'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5 shrink-0" />
                  <span>Lista Precios</span>
                </button>
              </div>
            </div>

            {/* Title & Subtitle */}
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título del catálogo
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Catálogo de Productos"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subtítulo o vigencia (opcional)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Ej. Ofertas de Fin de Mes · Válido hasta agotar existencias"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                />
              </div>
            </div>

            {/* Manual Article Picker & Starred Featured Items */}
            <div className="space-y-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPickerExpanded((v) => !v)}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="text-xs font-semibold text-slate-800">
                  Selección de artículos ({totalSelectedProducts} de {candidateProducts.length})
                </span>
                {pickerExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {pickerExpanded && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar por nombre, código o categoría..."
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  {/* Quick Selection Controls */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={handleSelectAllVisible}
                      className="flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                      <span>Marcar visibles</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Square className="w-3.5 h-3.5 shrink-0" />
                      <span>Limpiar todo</span>
                    </button>
                  </div>

                  {/* Scrollable Article Check List */}
                  <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {visiblePickerProducts.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Sin artículos que coincidan con el filtro.
                      </div>
                    ) : (
                      visiblePickerProducts.map((p) => {
                        const checked = isProductIncluded(p.id);
                        const starred = featuredIds.has(p.id);
                        const pricing = computeCatalogPricing(p);

                        return (
                          <div
                            key={p.id}
                            className={`px-2.5 py-2 flex items-center gap-2 transition-colors ${
                              checked ? 'bg-white' : 'bg-slate-50/70 opacity-65'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleProductIncluded(p.id)}
                              aria-label={checked ? `Desmarcar ${p.name}` : `Marcar ${p.name}`}
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-slate-900 border-slate-900 text-white'
                                  : 'border-slate-300 bg-white hover:border-slate-500'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleProductIncluded(p.id)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="text-xs font-medium text-slate-900 truncate">
                                {p.name}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums truncate">
                                <span className="font-semibold text-slate-700">
                                  {formatCurrencyL(pricing.finalPrice)}
                                </span>
                                {pricing.hasDiscount && pricing.discountLabel && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-rose-700">
                                      {pricing.discountLabel}
                                    </span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  {cleanCategoryName(p.category) || 'General'}
                                </span>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleProductFeatured(p.id)}
                              title={
                                starred
                                  ? 'Quitar marca de Destacado'
                                  : 'Marcar como artículo Destacado (aparece primero)'
                              }
                              aria-label={
                                starred ? `Quitar destacado de ${p.name}` : `Destacar ${p.name}`
                              }
                              className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
                                starred
                                  ? 'text-amber-500 hover:text-amber-600'
                                  : 'text-slate-300 hover:text-slate-500'
                              }`}
                            >
                              <Star
                                className="w-3.5 h-3.5"
                                fill={starred ? 'currentColor' : 'none'}
                              />
                            </button>
                          </div>
                        );
                      })
                    )}
                    {candidateProducts.length > PICKER_VISIBLE_CAP && (
                      <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 text-center">
                        Mostrando {PICKER_VISIBLE_CAP} de {candidateProducts.length}. Usa el buscador
                        para encontrar un artículo específico.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Category Selection */}
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Categorías ({selectedCategories.length === 0 ? 'Todas' : selectedCategories.length})
                </label>
                {selectedCategories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategories([])}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    Ver todas
                  </button>
                )}
              </div>

              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedCategories([])}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    selectedCategories.length === 0
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">Todas las categorías</span>
                  <span className="tabular-nums opacity-80 shrink-0 ml-2">
                    {allCategories.length}
                  </span>
                </button>
                {allCategories.map((cat) => {
                  const isSelected = selectedCategories.some(
                    (c) => c.toLowerCase() === cat.name.toLowerCase()
                  );
                  const displayCount = onlyInStock ? cat.inStockCount : cat.count;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => toggleCategory(cat.name)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-100 text-slate-900 font-semibold'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate">{cat.name}</span>
                      </span>
                      <span className="text-slate-500 tabular-nums shrink-0">{displayCount}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sort */}
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-700">
                Orden dentro de cada categoría
              </label>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as CatalogSortMode)}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <option value="name-asc">Nombre (A → Z)</option>
                <option value="price-asc">Precio (Menor a Mayor)</option>
                <option value="price-desc">Precio (Mayor a Menor)</option>
                <option value="code-asc">Código / SKU</option>
              </select>
            </div>

            {/* Content Toggles */}
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <span className="block text-xs font-semibold text-slate-700">
                Información visible
              </span>
              <div className="space-y-1.5 text-xs text-slate-700">
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Solo artículos con stock disponible</span>
                  <input
                    type="checkbox"
                    checked={onlyInStock}
                    onChange={(e) => setOnlyInStock(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Solo artículos con descuento (Ofertas)</span>
                  <input
                    type="checkbox"
                    checked={onlyDiscounted}
                    onChange={(e) => setOnlyDiscounted(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                {layout === 'visual-grid' && (
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span>Incluir fotografías de artículos</span>
                    <input
                      type="checkbox"
                      checked={showImages}
                      onChange={(e) => setShowImages(e.target.checked)}
                      className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                    />
                  </label>
                )}
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar precio de contado</span>
                  <input
                    type="checkbox"
                    checked={showCashPrice}
                    onChange={(e) => setShowCashPrice(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar precio de crédito</span>
                  <input
                    type="checkbox"
                    checked={showCreditPrice}
                    onChange={(e) => setShowCreditPrice(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Resaltar porcentaje de descuento</span>
                  <input
                    type="checkbox"
                    checked={showDiscountCallout}
                    onChange={(e) => setShowDiscountCallout(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar código / SKU</span>
                  <input
                    type="checkbox"
                    checked={showSku}
                    onChange={(e) => setShowSku(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar talla y colores</span>
                  <input
                    type="checkbox"
                    checked={showVariants}
                    onChange={(e) => setShowVariants(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar cantidad en stock</span>
                  <input
                    type="checkbox"
                    checked={showStock}
                    onChange={(e) => setShowStock(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Incluir índice de categorías</span>
                  <input
                    type="checkbox"
                    checked={showCategoryIndex}
                    onChange={(e) => setShowCategoryIndex(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Mostrar teléfono y dirección</span>
                  <input
                    type="checkbox"
                    checked={showHeaderContact}
                    onChange={(e) => setShowHeaderContact(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </aside>

          {/* Right Live Document Preview Canvas */}
          <main
            className={`${
              mobilePane === 'preview' ? 'block' : 'hidden'
            } lg:block lg:col-span-8 xl:col-span-8 bg-slate-100 overflow-y-auto p-4 sm:p-6 lg:p-8`}
          >
            {totalSelectedProducts === 0 ? (
              <div className="max-w-xl mx-auto mt-16 bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
                <p className="text-base font-bold text-slate-900">
                  {selectionMode === 'manual'
                    ? 'Tu selección manual está vacía'
                    : onlyDiscounted
                    ? 'No hay artículos con descuento activo'
                    : 'No hay artículos con los filtros actuales'}
                </p>
                <p className="text-sm text-slate-500">
                  {selectionMode === 'manual'
                    ? 'Marca los artículos que deseas incluir en la lista del panel izquierdo para armar tu catálogo promocional.'
                    : onlyDiscounted
                    ? 'Agrega descuentos a tus productos en Inventario o cambia a "Completo" o "Manual" para elegir los artículos.'
                    : 'Desactiva "Solo artículos con stock disponible" o cambia de categoría para ver artículos.'}
                </p>
                {candidateProducts.length > 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleSelectAllVisible}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Incluir los {candidateProducts.length} artículos visibles
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="max-w-[820px] mx-auto bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                {/* Top Editorial Bar */}
                <div className="h-1.5 bg-slate-900" />
                <div className="h-0.5" style={{ backgroundColor: accentHex }} />

                <div className="p-5 sm:p-8 space-y-6">
                  {/* Store Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {effectiveSettings.logoUrl && (
                        <img
                          src={effectiveSettings.logoUrl}
                          alt={effectiveSettings.storeName || 'Logo'}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 object-contain rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 uppercase tracking-tight truncate">
                          {effectiveSettings.storeName || 'Mi Tienda'}
                        </h3>
                        {effectiveSettings.tagline && (
                          <p className="text-xs text-slate-500 truncate">
                            {effectiveSettings.tagline}
                          </p>
                        )}
                        {showHeaderContact && (
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 font-medium mt-1">
                            {(effectiveSettings.whatsappOrderPhone || effectiveSettings.phone) && (
                              <span>
                                Tel/WhatsApp:{' '}
                                {effectiveSettings.whatsappOrderPhone || effectiveSettings.phone}
                              </span>
                            )}
                            {effectiveSettings.address && (
                              <>
                                {(effectiveSettings.whatsappOrderPhone ||
                                  effectiveSettings.phone) && <span aria-hidden="true">·</span>}
                                <span>{effectiveSettings.address}</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <div
                        className="text-sm sm:text-base font-extrabold uppercase tracking-wide"
                        style={{ color: accentHex }}
                      >
                        {options.title}
                      </div>
                      {options.subtitle && (
                        <p className="text-xs text-slate-500 mt-0.5">{options.subtitle}</p>
                      )}
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        {totalSelectedProducts} artículos · {groupedCatalog.length}{' '}
                        {groupedCatalog.length === 1 ? 'categoría' : 'categorías'}
                      </div>
                    </div>
                  </div>

                  {/* Category Index */}
                  {showCategoryIndex && groupedCatalog.length > 1 && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
                      <div className="text-xs font-semibold text-slate-600 mb-1.5">
                        Índice de categorías ({groupedCatalog.length})
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-800">
                        {groupedCatalog.map((g) => (
                          <span key={g.category} className="tabular-nums">
                            <strong>{g.category}</strong>{' '}
                            <span className="text-slate-500">({g.products.length})</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category Sections */}
                  <div className="space-y-6">
                    {previewGroups.map((group) => (
                      <section key={group.category} className="space-y-3">
                        <div className="bg-slate-900 text-white px-3.5 py-2 rounded-lg flex items-center justify-between gap-2">
                          <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide truncate">
                            {group.category}
                          </h4>
                          <span className="text-xs text-slate-300 tabular-nums shrink-0">
                            {group.products.length}{' '}
                            {group.products.length === 1 ? 'artículo' : 'artículos'}
                          </span>
                        </div>

                        {layout === 'price-list' ? (
                          <div className="border border-slate-200 rounded-lg overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                                  {showSku && <th className="py-2 px-3">Código</th>}
                                  <th className="py-2 px-3">Artículo</th>
                                  {showStock && <th className="py-2 px-3 text-center">Stock</th>}
                                  {showCashPrice && (
                                    <th className="py-2 px-3 text-right">Precio Contado</th>
                                  )}
                                  {showCreditPrice && (
                                    <th className="py-2 px-3 text-right">Precio Crédito</th>
                                  )}
                                  <th className="py-2 px-2 w-14 text-right"></th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-xs">
                                {group.products.map((p) => {
                                  const pricing = computeCatalogPricing(p);
                                  const isFeatured = featuredIds.has(p.id);
                                  const colors = getProductColors(p);
                                  const varParts = [
                                    p.size ? `Talla: ${p.size}` : '',
                                    colors.length > 0 ? colors.slice(0, 3).join(', ') : '',
                                  ].filter(Boolean);
                                  return (
                                    <tr key={p.id} className="group hover:bg-slate-50/70">
                                      {showSku && (
                                        <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                          {p.code}
                                        </td>
                                      )}
                                      <td className="py-2 px-3">
                                        <div className="font-semibold text-slate-900">
                                          {p.name}
                                          {isFeatured && (
                                            <span
                                              className="ml-1.5 text-[10px] font-bold uppercase tracking-wide"
                                              style={{ color: accentHex }}
                                            >
                                              · Destacado
                                            </span>
                                          )}
                                        </div>
                                        {showVariants && varParts.length > 0 && (
                                          <div className="text-[11px] text-slate-500">
                                            {varParts.join(' · ')}
                                          </div>
                                        )}
                                      </td>
                                      {showStock && (
                                        <td className="py-2 px-3 text-center font-semibold tabular-nums text-slate-700">
                                          {Number(p.stock) || 0}
                                        </td>
                                      )}
                                      {showCashPrice && (
                                        <td className="py-2 px-3 text-right whitespace-nowrap tabular-nums">
                                          {pricing.hasDiscount && (
                                            <div className="text-[10px] text-slate-400">
                                              <span className="line-through">
                                                {formatCurrencyL(pricing.regularPrice)}
                                              </span>
                                              {showDiscountCallout && pricing.discountLabel && (
                                                <span className="ml-1 font-semibold text-rose-700">
                                                  {pricing.discountLabel}
                                                </span>
                                              )}
                                            </div>
                                          )}
                                          <div
                                            className="font-bold text-sm"
                                            style={{ color: accentHex }}
                                          >
                                            {formatCurrencyL(pricing.finalPrice)}
                                          </div>
                                        </td>
                                      )}
                                      {showCreditPrice && (
                                        <td className="py-2 px-3 text-right whitespace-nowrap tabular-nums font-semibold text-slate-700">
                                          {pricing.hasCreditPrice
                                            ? formatCurrencyL(pricing.creditPrice)
                                            : '—'}
                                        </td>
                                      )}
                                      <td className="py-2 px-2 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center gap-0.5">
                                          <button
                                            type="button"
                                            onClick={() => toggleProductFeatured(p.id)}
                                            title={isFeatured ? 'Quitar destacado' : 'Destacar'}
                                            className={`p-1 rounded transition-colors cursor-pointer ${
                                              isFeatured
                                                ? 'text-amber-500'
                                                : 'text-slate-300 hover:text-slate-600'
                                            }`}
                                          >
                                            <Star
                                              className="w-3.5 h-3.5"
                                              fill={isFeatured ? 'currentColor' : 'none'}
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => toggleProductIncluded(p.id)}
                                            title="Quitar de este catálogo"
                                            className="p-1 rounded text-slate-300 hover:text-rose-600 transition-colors cursor-pointer"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                            {group.products.map((p) => {
                              const pricing = computeCatalogPricing(p);
                              const isFeatured = featuredIds.has(p.id);
                              const showDisc = showDiscountCallout && pricing.hasDiscount;
                              const colors = getProductColors(p);
                              const varParts = [
                                p.size ? `Talla: ${p.size}` : '',
                                colors.length > 0 ? colors.slice(0, 3).join(', ') : '',
                              ].filter(Boolean);
                              const initials = String(p.name || 'A')
                                .trim()
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((w) => w[0] || '')
                                .join('')
                                .toUpperCase();

                              const metaItems = [
                                isFeatured ? 'Destacado' : '',
                                showDisc && pricing.discountLabel
                                  ? `Oferta ${pricing.discountLabel}`
                                  : '',
                                showSku && p.code ? `Cód. ${p.code}` : '',
                                showStock ? `Disp: ${Number(p.stock) || 0}` : '',
                              ].filter(Boolean);

                              return (
                                <article
                                  key={p.id}
                                  className="relative group border rounded-xl bg-white overflow-hidden flex flex-col transition-colors"
                                  style={{
                                    borderColor: isFeatured ? accentHex : '#e2e8f0',
                                  }}
                                >
                                  {/* Quick Preview Card Controls (Star / Remove) */}
                                  <div className="absolute top-2 right-2 z-10 flex items-center gap-1 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => toggleProductFeatured(p.id)}
                                      title={
                                        isFeatured
                                          ? 'Quitar marca de Destacado'
                                          : 'Marcar como Destacado'
                                      }
                                      className={`w-7 h-7 rounded-md bg-white/95 border border-slate-200 shadow-xs flex items-center justify-center cursor-pointer transition-colors ${
                                        isFeatured
                                          ? 'text-amber-500'
                                          : 'text-slate-500 hover:text-amber-500'
                                      }`}
                                    >
                                      <Star
                                        className="w-3.5 h-3.5"
                                        fill={isFeatured ? 'currentColor' : 'none'}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleProductIncluded(p.id)}
                                      title="Quitar artículo del catálogo"
                                      className="w-7 h-7 rounded-md bg-white/95 border border-slate-200 shadow-xs text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {showImages && (
                                    <CatalogPdfPreviewThumb
                                      product={p}
                                      companyId={effectiveSettings.companyId}
                                      initials={initials}
                                    />
                                  )}

                                  <div className="p-3 flex-1 flex flex-col gap-1.5">
                                    {metaItems.length > 0 && (
                                      <div
                                        className={`flex items-center gap-1.5 text-[11px] tabular-nums truncate ${
                                          isFeatured || showDisc
                                            ? 'font-semibold'
                                            : 'text-slate-500'
                                        }`}
                                        style={
                                          isFeatured || showDisc
                                            ? { color: accentHex }
                                            : undefined
                                        }
                                      >
                                        <span className="truncate">{metaItems.join(' · ')}</span>
                                      </div>
                                    )}

                                    <h5 className="text-xs sm:text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                                      {p.name}
                                    </h5>

                                    {showVariants && varParts.length > 0 && (
                                      <p className="text-[11px] text-slate-500 line-clamp-1">
                                        {varParts.join(' · ')}
                                      </p>
                                    )}

                                    <div className="mt-auto pt-2 border-t border-slate-100 space-y-0.5">
                                      {showCashPrice && (
                                        <div className="flex items-baseline justify-between gap-2">
                                          <span className="text-[11px] text-slate-500">
                                            {showCreditPrice && pricing.hasCreditPrice
                                              ? 'Contado'
                                              : 'Precio'}
                                          </span>
                                          <div className="text-right tabular-nums">
                                            {pricing.hasDiscount && (
                                              <span className="text-[10px] text-slate-400 line-through mr-1.5">
                                                {formatCurrencyL(pricing.regularPrice)}
                                              </span>
                                            )}
                                            <span
                                              className="text-sm font-bold"
                                              style={{ color: accentHex }}
                                            >
                                              {formatCurrencyL(pricing.finalPrice)}
                                            </span>
                                          </div>
                                        </div>
                                      )}
                                      {showCreditPrice && pricing.hasCreditPrice && (
                                        <div className="flex items-baseline justify-between gap-2">
                                          <span className="text-[11px] text-slate-500">Crédito</span>
                                          <span className="text-xs font-semibold text-slate-700 tabular-nums">
                                            {formatCurrencyL(pricing.creditPrice)}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    ))}
                  </div>

                  {totalSelectedProducts > PREVIEW_ITEM_CAP && (
                    <div className="text-center py-3 px-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                      Mostrando los primeros {PREVIEW_ITEM_CAP} artículos en la vista previa rápida.
                      Al descargar el PDF o imprimir se incluirán los{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {totalSelectedProducts}
                      </strong>{' '}
                      artículos completos.
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
