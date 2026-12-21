import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { Product, Supplier, StoreSettings, StoreWarehousesData } from '../types';
import {
  getDefaultWarehousesForStore,
  getProductStockInWarehouse,
} from '../firebase/firestoreService';
import {
  Plus,
  Search,
  Box,
  Pencil,
  Trash2,
  X,
  Barcode,
  Sparkles,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Tag,
  Percent,
  Check,
  TrendingUp,
  Printer,
  Download,
  Boxes,
  Palette,
  Images,
  ArrowLeftRight,
  BookOpen,
} from 'lucide-react';
import {
  PRESET_PRODUCT_COLORS,
  getProductColors,
  getProductColorStock,
  normalizeColorStocks,
  resolveColorSwatch,
  sumColorStocks,
} from '../utils/productColorUtils';

import { ConfirmDialog } from './ConfirmDialog';
import { ImageUploader } from './ImageUploader';
import { AdaptiveImage } from './AdaptiveImage';
import {
  InventoryMobileCardSkeleton,
  InventoryTableRowsSkeleton,
} from './SkeletonLoaders';
import { BulkStockImportModal, StockUpdateMode } from './BulkStockImportModal';
import { PrintFormatModal } from './PrintFormatModal';
import { CatalogPdfBuilderModal } from './CatalogPdfBuilderModal';
import { buildInventoryReportHtml, downloadInventoryReportPdf } from '../utils/printPdfService';
import {
  cleanCategoryName,
  matchesCategoryFilter,
  matchesProductSearch,
  matchesSupplierFilter,
  normalizeSearchText,
  scoreProductSearchRelevance,
} from '../utils/productSearch';
import {
  SequentialSkuConfig,
  loadSequentialSkuConfig,
  saveSequentialSkuConfig,
  computeNextSequentialSku,
  generateBarcodeBars,
} from '../utils/sequentialSku';

interface InventoryViewProps {
  inventory: Product[];
  suppliers: Supplier[];
  storeSettings?: StoreSettings;
  warehousesData?: StoreWarehousesData;
  isLoading?: boolean;
  initialSearchCode?: string;
  onClearInitialSearch?: () => void;
  maxProducts?: number;
  saasAdminPhone?: string;
  onSaveProduct: (
    product: Product,
    oldCode?: string,
    options?: { explicitClearImg?: boolean; explicitClearImg2?: boolean }
  ) => void;
  onBulkSaveProducts?: (
    products: Product[],
    newSuppliers: Supplier[],
    summary: {
      createdCount: number;
      updatedCount: number;
      totalUnitsProcessed: number;
      mode: StockUpdateMode;
      targetWarehouseId?: string;
      targetWarehouseName?: string;
    }
  ) => Promise<void>;
  onDeleteProduct: (id: string) => void;
  onOpenSupplierModal: () => void;
  showModalInitially?: boolean;
  onCloseInitialModal?: () => void;
  showToast?: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  inventory,
  suppliers,
  storeSettings,
  warehousesData,
  isLoading = false,
  initialSearchCode = '',
  onClearInitialSearch,
  maxProducts = 0,
  onSaveProduct,
  onBulkSaveProducts,
  onDeleteProduct,
  onOpenSupplierModal,
  showModalInitially = false,
  onCloseInitialModal,
  showToast,
}) => {
  const [searchText, setSearchText] = useState(initialSearchCode);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedSupplier, setSelectedSupplier] = useState('all');
  const [sortOption, setSortOption] = useState<
    | 'default'
    | 'stock-desc'
    | 'stock-asc'
    | 'price-desc'
    | 'price-asc'
    | 'cost-desc'
    | 'cost-asc'
    | 'profit-desc'
    | 'profit-asc'
    | 'name-asc'
    | 'name-desc'
    | 'code-asc'
    | 'code-desc'
  >('stock-desc');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(showModalInitially);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [showInventoryPrintModal, setShowInventoryPrintModal] = useState(false);
  const [showCatalogPdfModal, setShowCatalogPdfModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isUploadingImage2, setIsUploadingImage2] = useState(false);
  const [customColorDraft, setCustomColorDraft] = useState('');
  const [productModalTab, setProductModalTab] = useState<
    'general' | 'bodegas' | 'variantes' | 'sku' | 'fotos'
  >('general');

  // Deletion confirmation state
  const [itemToDelete, setItemToDelete] = useState<Product | null>(null);

  // Quick Per-Article Discount Modal State
  const [quickDiscountProduct, setQuickDiscountProduct] = useState<Product | null>(null);
  const [quickDiscountType, setQuickDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [quickDiscountValue, setQuickDiscountValue] = useState<string>('');

  // Inline Quick Stock Edit State in Table / Cards
  const [inlineStockItemCode, setInlineStockItemCode] = useState<string | null>(null);
  const [inlineStockInputValue, setInlineStockInputValue] = useState<string>('');
  const [modalStockInputText, setModalStockInputText] = useState<string>('0');
  const [colorStockInputs, setColorStockInputs] = useState<Record<string, string>>({});

  const activeWarehouses = useMemo(() => {
    const raw =
      Array.isArray(warehousesData?.warehouses) && warehousesData!.warehouses.length > 0
        ? warehousesData!.warehouses
        : getDefaultWarehousesForStore();
    const active = raw.filter((w) => w.isActive !== false);
    return active.length > 0 ? active : getDefaultWarehousesForStore();
  }, [warehousesData]);

  const mainWarehouse = useMemo(
    () => activeWarehouses.find((w) => w.isMainSalesFloor) || activeWarehouses[0],
    [activeWarehouses]
  );

  // Form State
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: 'Ropa',
    size: '',
    colors: [] as string[],
    colorStocks: {} as Record<string, number>,
    stock: 0,
    targetWarehouseId: mainWarehouse?.id || 'principal',
    supplier: '',
    cost: 0,
    price: 0,
    creditPrice: 0,
    discountType: 'fixed' as 'fixed' | 'percent',
    discountValue: 0,
    img: '',
    img2: '',
  });
  const [isCustomCategoryMode, setIsCustomCategoryMode] = useState<boolean>(false);

  // Sequential SKU / Barcode ("SKU Corrido") configuration state
  const [seqSkuConfig, setSeqSkuConfig] = useState<SequentialSkuConfig>(() =>
    loadSequentialSkuConfig()
  );

  // Re-sync sequential SKU config if company changes
  useEffect(() => {
    setSeqSkuConfig(loadSequentialSkuConfig());
  }, [storeSettings?.storeName]);

  const nextSequentialInfo = useMemo(
    () => computeNextSequentialSku(inventory, seqSkuConfig),
    [inventory, seqSkuConfig]
  );

  const handleUpdateSeqSkuConfig = (
    partial: Partial<SequentialSkuConfig>,
    autoApplyToCurrentForm = false
  ) => {
    setSeqSkuConfig((prev) => {
      const updated: SequentialSkuConfig = { ...prev, ...partial };
      saveSequentialSkuConfig(updated);
      if (autoApplyToCurrentForm && !editingProduct) {
        const computed = computeNextSequentialSku(inventory, updated);
        setFormData((f) => ({ ...f, code: computed.nextCode }));
      }
      return updated;
    });
  };

  useEffect(() => {
    if (initialSearchCode) {
      setSearchText(initialSearchCode);
      setSelectedCategory('all');
      setSelectedSupplier('all');
      if (onClearInitialSearch) {
        onClearInitialSearch();
      }
    }
  }, [initialSearchCode, onClearInitialSearch]);

  useEffect(() => {
    if (showModalInitially) {
      handleOpenCreate();
      if (onCloseInitialModal) onCloseInitialModal();
    }
  }, [showModalInitially]);

  const handleOpenCreate = () => {
    if (maxProducts > 0 && inventory.length >= maxProducts) {
      if (showToast) {
        showToast(
          `Has alcanzado el límite de tu plan (${inventory.length}/${maxProducts} productos). Contacta al Administrador SaaS para ampliar tu plan.`,
          'warning'
        );
      }
      return;
    }
    const latestSeqConfig = loadSequentialSkuConfig();
    setSeqSkuConfig(latestSeqConfig);
    const autoSeqCode = latestSeqConfig.enabled
      ? computeNextSequentialSku(inventory, latestSeqConfig).nextCode
      : '';

    const defaultCategory =
      categories.length > 0 ? categories[0] : 'General';
    setEditingProduct(null);
    setFormData({
      code: autoSeqCode,
      name: '',
      category: defaultCategory,
      size: '',
      colors: [],
      colorStocks: {},
      stock: 0,
      targetWarehouseId: mainWarehouse?.id || 'principal',
      supplier: availableSupplierNames.length > 0 ? availableSupplierNames[0] : '',
      cost: 0,
      price: 0,
      creditPrice: 0,
      discountType: 'fixed',
      discountValue: 0,
      img: '',
      img2: '',
    });
    setCustomColorDraft('');
    setColorStockInputs({});
    setModalStockInputText('0');
    setIsCustomCategoryMode(false);
    setProductModalTab('general');
    setIsModalOpen(true);
  };

  const getPreferredWarehouseForProduct = (product: Product): string => {
    let bestWhId = mainWarehouse?.id || 'principal';
    let bestWhStock = -1;

    if (product.warehouseStocks && typeof product.warehouseStocks === 'object') {
      for (const [whKey, rawQty] of Object.entries(product.warehouseStocks)) {
        const qty = Math.max(0, Math.round(Number(rawQty) || 0));
        if (qty > bestWhStock) {
          bestWhStock = qty;
          bestWhId = whKey;
        }
      }
    }

    if (activeWarehouses.length > 0) {
      for (const wh of activeWarehouses) {
        const whStock = getProductStockInWarehouse(product, wh.id, activeWarehouses);
        if (whStock > bestWhStock) {
          bestWhStock = whStock;
          bestWhId = wh.id;
        }
      }
    }

    return bestWhId;
  };

  const computeNormalizedWarehouseStocks = (
    product: Product | null,
    enteredStock: number,
    targetWarehouseId: string
  ): Record<string, number> => {
    const cleanStock = Math.max(0, Math.round(Number(enteredStock) || 0));
    const targetWhId = targetWarehouseId || mainWarehouse?.id || 'principal';
    const whMap: Record<string, number> = {};

    if (!product) {
      activeWarehouses.forEach((w) => {
        whMap[w.id] = w.id === targetWhId ? cleanStock : 0;
      });
      if (whMap[targetWhId] === undefined) {
        whMap[targetWhId] = cleanStock;
      }
      return whMap;
    }

    const hadExplicitMap =
      Boolean(product.warehouseStocks) && Object.keys(product.warehouseStocks || {}).length > 0;

    if (hadExplicitMap) {
      for (const [k, v] of Object.entries(product.warehouseStocks || {})) {
        whMap[k] = Math.max(0, Math.round(Number(v) || 0));
      }
      activeWarehouses.forEach((w) => {
        if (whMap[w.id] === undefined) {
          whMap[w.id] = 0;
        }
      });
    } else {
      activeWarehouses.forEach((w) => {
        whMap[w.id] = getProductStockInWarehouse(product, w.id, activeWarehouses);
      });
    }

    if (whMap[targetWhId] === undefined) {
      whMap[targetWhId] = 0;
    }

    const currentMapSum = Object.values(whMap).reduce(
      (acc, v) => acc + Math.max(0, Math.round(Number(v) || 0)),
      0
    );
    const delta = cleanStock - currentMapSum;

    if (delta > 0) {
      whMap[targetWhId] = Math.max(0, Math.round(Number(whMap[targetWhId]) || 0) + delta);
    } else if (delta < 0) {
      let remainingToDeduct = Math.abs(delta);
      const inTarget = Math.max(0, Math.round(Number(whMap[targetWhId]) || 0));
      const deductFromTarget = Math.min(inTarget, remainingToDeduct);
      whMap[targetWhId] = inTarget - deductFromTarget;
      remainingToDeduct -= deductFromTarget;

      if (remainingToDeduct > 0) {
        const otherWhKeys = Object.keys(whMap).filter(
          (k) => k !== targetWhId && (Number(whMap[k]) || 0) > 0
        );
        for (const k of otherWhKeys) {
          if (remainingToDeduct <= 0) break;
          const inOther = Math.max(0, Math.round(Number(whMap[k]) || 0));
          const deductFromOther = Math.min(inOther, remainingToDeduct);
          whMap[k] = inOther - deductFromOther;
          remainingToDeduct -= deductFromOther;
        }
      }
    }

    // Final mathematical guarantee: sum of warehouseStocks MUST equal cleanStock
    const checkSum = Object.values(whMap).reduce(
      (acc, v) => acc + Math.max(0, Math.round(Number(v) || 0)),
      0
    );
    if (checkSum !== cleanStock) {
      for (const k of Object.keys(whMap)) {
        whMap[k] = 0;
      }
      whMap[targetWhId] = cleanStock;
    }

    return whMap;
  };

  const handleQuickAdjustStock = (product: Product, newStockValue: number) => {
    const cleanNewStock = Math.max(0, Math.round(Number(newStockValue) || 0));
    const targetWhId = getPreferredWarehouseForProduct(product);
    const nextWarehouseStocks = computeNormalizedWarehouseStocks(
      product,
      cleanNewStock,
      targetWhId
    );
    let nextColorStocks = product.colorStocks;
    const prodColors = getProductColors(product);
    if (product.colorStocks && prodColors.length === 1) {
      nextColorStocks = { [prodColors[0]]: cleanNewStock };
    }
    const updatedProduct: Product = {
      ...product,
      stock: cleanNewStock,
      warehouseStocks: nextWarehouseStocks,
      ...(nextColorStocks ? { colorStocks: nextColorStocks } : {}),
    };
    onSaveProduct(updatedProduct, product.code);
    setInlineStockItemCode(null);
    if (showToast) {
      showToast(
        `Stock de "${product.name}" (${product.code}) actualizado a ${cleanNewStock} uds.`,
        'success'
      );
    }
  };

  const handleSetColorStockValue = (colorName: string, rawText: string) => {
    setColorStockInputs((prev) => ({ ...prev, [colorName]: rawText }));
    const parsed = parseInt(rawText, 10);
    const cleanQty = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);

    setFormData((prev) => {
      const nextColorStocks: Record<string, number> = {};
      for (const c of prev.colors) {
        if (c === colorName) {
          nextColorStocks[c] = cleanQty;
        } else {
          const existingKey = Object.keys(prev.colorStocks || {}).find(
            (k) => k.toLowerCase() === c.toLowerCase()
          );
          nextColorStocks[c] = existingKey
            ? Math.max(0, Math.round(Number(prev.colorStocks[existingKey]) || 0))
            : 0;
        }
      }
      const nextTotal = sumColorStocks(nextColorStocks);
      setModalStockInputText(String(nextTotal));
      return {
        ...prev,
        colorStocks: nextColorStocks,
        stock: nextTotal,
      };
    });
  };

  const handleBlurColorStockInput = (colorName: string) => {
    const rawText = colorStockInputs[colorName];
    const parsed = parseInt(rawText ?? '', 10);
    const clean = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    setColorStockInputs((prev) => ({ ...prev, [colorName]: String(clean) }));
  };

  const handleUpdateSelectedColors = (nextColors: string[]) => {
    const cleanNext = nextColors.map((c) => String(c || '').trim()).filter(Boolean);
    const hadPerColorActive = Object.keys(formData.colorStocks || {}).length > 0;

    if (cleanNext.length === 0) {
      setColorStockInputs({});
      setFormData((prev) => ({
        ...prev,
        colors: [],
        colorStocks: {},
      }));
      return;
    }

    const nextColorStocks: Record<string, number> = {};
    const nextInputs: Record<string, string> = {};

    for (const c of cleanNext) {
      const existingKey = Object.keys(formData.colorStocks || {}).find(
        (k) => k.toLowerCase() === c.toLowerCase()
      );
      const qty = existingKey
        ? Math.max(0, Math.round(Number(formData.colorStocks[existingKey]) || 0))
        : 0;
      if (hadPerColorActive || existingKey) {
        nextColorStocks[c] = qty;
        nextInputs[c] =
          colorStockInputs[c] !== undefined
            ? colorStockInputs[c]
            : existingKey && colorStockInputs[existingKey] !== undefined
            ? colorStockInputs[existingKey]
            : String(qty);
      } else {
        nextInputs[c] = colorStockInputs[c] !== undefined ? colorStockInputs[c] : '0';
      }
    }

    setColorStockInputs(nextInputs);

    if (hadPerColorActive && Object.keys(nextColorStocks).length > 0) {
      const nextTotal = sumColorStocks(nextColorStocks);
      setModalStockInputText(String(nextTotal));
      setFormData((prev) => ({
        ...prev,
        colors: cleanNext,
        colorStocks: nextColorStocks,
        stock: nextTotal,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        colors: cleanNext,
        colorStocks: nextColorStocks,
      }));
    }
  };

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    const savedType = product.discountType === 'percent' ? 'percent' : 'fixed';
    const savedVal =
      product.discountValue !== undefined
        ? Number(product.discountValue) || 0
        : Number(product.discount) || 0;

    const preferredWhId = getPreferredWarehouseForProduct(product);
    const currentStock = Math.max(0, Math.round(Number(product.stock) || 0));
    const initialColors = getProductColors(product);
    const initialColorStocks =
      normalizeColorStocks(initialColors, product.colorStocks) || {};
    const initialColorInputs: Record<string, string> = {};
    for (const c of initialColors) {
      initialColorInputs[c] =
        initialColorStocks[c] !== undefined ? String(initialColorStocks[c]) : '0';
    }

    setFormData({
      code: product.code,
      name: product.name,
      category: cleanCategoryName(product.category || 'Otros') || 'Otros',
      size: product.size || '',
      colors: initialColors,
      colorStocks: initialColorStocks,
      stock: currentStock,
      targetWarehouseId: preferredWhId,
      supplier: (product.supplier || '').trim(),
      cost: product.cost,
      price: product.price,
      creditPrice: Number(product.creditPrice) || 0,
      discountType: savedType,
      discountValue: savedVal,
      img: product.img || '',
      img2: product.img2 || '',
    });
    setCustomColorDraft('');
    setColorStockInputs(initialColorInputs);
    setModalStockInputText(String(currentStock));
    setIsCustomCategoryMode(false);
    setProductModalTab('general');
    setIsModalOpen(true);
  };

  const handleOpenQuickDiscount = (product: Product) => {
    setQuickDiscountProduct(product);
    const savedType = product.discountType === 'percent' ? 'percent' : 'fixed';
    const savedVal =
      product.discountValue !== undefined && Number(product.discountValue) > 0
        ? String(product.discountValue)
        : Number(product.discount) > 0
        ? String(product.discount)
        : '';
    setQuickDiscountType(savedType);
    setQuickDiscountValue(savedVal);
  };

  const handleSaveQuickDiscount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDiscountProduct) return;

    const basePrice = Math.max(0, Number(quickDiscountProduct.price) || 0);
    const rawVal = Math.max(0, parseFloat(quickDiscountValue) || 0);
    const computedDiscount =
      quickDiscountType === 'percent'
        ? Math.min(basePrice, (basePrice * Math.min(100, rawVal)) / 100)
        : Math.min(basePrice, rawVal);

    const updatedItem: Product = {
      ...quickDiscountProduct,
      discount: Number(computedDiscount.toFixed(2)),
      discountType: quickDiscountType,
      discountValue: Number(rawVal.toFixed(2)),
    };

    onSaveProduct(updatedItem, quickDiscountProduct.code);
    if (showToast) {
      if (computedDiscount > 0) {
        showToast(
          `Descuento de L. ${computedDiscount.toFixed(2)} asignado a "${quickDiscountProduct.name}"`,
          'success'
        );
      } else {
        showToast(`Se quitó el descuento de "${quickDiscountProduct.name}"`, 'info');
      }
    }
    setQuickDiscountProduct(null);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingProduct(null);
  };

  const handleAutoGenerateCode = () => {
    // Primary action: generate next ascending sequential SKU ("SKU Corrido")
    const computed = computeNextSequentialSku(inventory, seqSkuConfig);
    setFormData((prev) => ({ ...prev, code: computed.nextCode }));
  };

  const handleAutoGenerateCategoryCode = () => {
    const prefix = (formData.category || 'PROD').substring(0, 3).toUpperCase();
    const countWithPrefix = inventory.filter((p) => p.code.startsWith(prefix)).length + 1;
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const newCode = `${prefix}-${String(countWithPrefix).padStart(2, '0')}-${randomSuffix}`;
    setFormData((prev) => ({ ...prev, code: newCode }));
  };

  const computedFormDiscount = React.useMemo(() => {
    const basePrice = Math.max(0, Number(formData.price) || 0);
    const rawVal = Math.max(0, Number(formData.discountValue) || 0);
    if (rawVal <= 0 || basePrice <= 0) return 0;
    if (formData.discountType === 'percent') {
      return Math.min(basePrice, (basePrice * Math.min(100, rawVal)) / 100);
    }
    return Math.min(basePrice, rawVal);
  }, [formData.price, formData.discountType, formData.discountValue]);

  const saveFormProduct = (keepOpenForNext: boolean) => {
    if (!formData.name.trim()) {
      setProductModalTab('general');
      if (showToast) {
        showToast('Ingresa el nombre del artículo antes de guardar.', 'warning');
      }
      return;
    }
    if (!formData.code.trim()) {
      setProductModalTab('general');
      if (showToast) {
        showToast('Ingresa o genera un código / SKU para el artículo.', 'warning');
      }
      return;
    }

    const parsedTextStock =
      modalStockInputText.trim() !== '' ? Number(modalStockInputText) : Number(formData.stock);
    const enteredStock = Math.max(0, Math.round(Number.isFinite(parsedTextStock) ? parsedTextStock : 0));
    const targetWhId = formData.targetWarehouseId || mainWarehouse?.id || 'principal';

    const nextWarehouseStocks = computeNormalizedWarehouseStocks(
      editingProduct,
      enteredStock,
      targetWhId
    );
    const finalTotalStock = enteredStock;

    const cleanColors = (formData.colors || [])
      .map((c) => String(c || '').trim())
      .filter(Boolean);

    const hasActiveColorStocks =
      cleanColors.length > 0 && Object.keys(formData.colorStocks || {}).length > 0;
    const normalizedColorStocks = hasActiveColorStocks
      ? normalizeColorStocks(cleanColors, formData.colorStocks)
      : undefined;

    const savedItem: Product = {
      id: editingProduct ? editingProduct.id : Date.now().toString(),
      code: formData.code.trim(),
      name: formData.name.trim(),
      category: cleanCategoryName(formData.category) || 'General',
      size: formData.size.trim(),
      color: cleanColors.join(', '),
      colors: cleanColors,
      colorStocks: normalizedColorStocks,
      stock: finalTotalStock,
      warehouseStocks: nextWarehouseStocks,
      supplier: formData.supplier.trim(),
      cost: Number(formData.cost) || 0,
      price: Number(formData.price) || 0,
      creditPrice: Number(formData.creditPrice) > 0 ? Number(formData.creditPrice) : undefined,
      discount: Number(computedFormDiscount.toFixed(2)),
      discountType: formData.discountType,
      discountValue: Math.max(0, Number(formData.discountValue) || 0),
      img: formData.img.trim(),
      img2: formData.img2.trim(),
    };

    const explicitClearImg = Boolean(editingProduct?.img && !formData.img.trim());
    const explicitClearImg2 = Boolean(editingProduct?.img2 && !formData.img2.trim());
    onSaveProduct(savedItem, editingProduct?.code, {
      explicitClearImg,
      explicitClearImg2,
    });

    if (keepOpenForNext && !editingProduct) {
      // Immediately prepare the next sequential SKU passing savedItem.code as already used
      const nextCodeAfterSave = seqSkuConfig.enabled
        ? computeNextSequentialSku(inventory, seqSkuConfig, [savedItem.code]).nextCode
        : '';
      setFormData((prev) => ({
        ...prev,
        code: nextCodeAfterSave,
        name: '',
        size: '',
        colors: [],
        colorStocks: {},
        stock: 0,
        cost: 0,
        price: 0,
        creditPrice: 0,
        discountValue: 0,
        img: '',
        img2: '',
      }));
      setCustomColorDraft('');
      setColorStockInputs({});
      setModalStockInputText('0');
      if (showToast) {
        showToast(
          `Artículo "${savedItem.name}" (${savedItem.code}) guardado. Siguiente SKU: ${nextCodeAfterSave || 'listo'}`,
          'success'
        );
      }
    } else {
      handleCloseModal();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveFormProduct(false);
  };

  // Fast non-blocking search typing with useDeferredValue
  const deferredSearch = React.useDeferredValue(searchText);

  // Pagination State — limits DOM rendering to keep app fast and smooth
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number | 'all'>(35);

  // Reset page to 1 when filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [deferredSearch, selectedCategory, selectedSupplier, sortOption]);

  // Filter & Sort inventory items (Mayor a menor stock, precio, costo, etc.)
  const hasSearchMatchesInOtherFilters = React.useMemo(() => {
    const trimmedSearch = deferredSearch.trim();
    if (!trimmedSearch) return false;
    if (selectedCategory === 'all' && selectedSupplier === 'all') return false;
    return inventory.some((item) => matchesProductSearch(item, trimmedSearch));
  }, [inventory, deferredSearch, selectedCategory, selectedSupplier]);

  const filteredInventory = React.useMemo(() => {
    const trimmedSearch = deferredSearch.trim();
    const filtered = inventory.filter((item) => {
      const matchesSearch = matchesProductSearch(item, trimmedSearch);
      const matchesCategory = matchesCategoryFilter(item.category, selectedCategory);
      const matchesSupplier = matchesSupplierFilter(item.supplier, selectedSupplier);

      return matchesSearch && matchesCategory && matchesSupplier;
    });

    return [...filtered].sort((a, b) => {
      if (trimmedSearch) {
        const scoreDiff =
          scoreProductSearchRelevance(b, trimmedSearch) -
          scoreProductSearchRelevance(a, trimmedSearch);
        if (scoreDiff !== 0) return scoreDiff;
      }

      switch (sortOption) {
        case 'stock-desc':
          return (Number(b.stock) || 0) - (Number(a.stock) || 0);
        case 'stock-asc':
          return (Number(a.stock) || 0) - (Number(b.stock) || 0);
        case 'price-desc':
          return (Number(b.price) || 0) - (Number(a.price) || 0);
        case 'price-asc':
          return (Number(a.price) || 0) - (Number(b.price) || 0);
        case 'cost-desc':
          return (Number(b.cost) || 0) - (Number(a.cost) || 0);
        case 'cost-asc':
          return (Number(a.cost) || 0) - (Number(b.cost) || 0);
        case 'profit-desc': {
          const aFinal = Math.max(0, (Number(a.price) || 0) - (Number(a.discount) || 0));
          const bFinal = Math.max(0, (Number(b.price) || 0) - (Number(b.discount) || 0));
          const aProfit = aFinal - (Number(a.cost) || 0);
          const bProfit = bFinal - (Number(b.cost) || 0);
          return bProfit - aProfit;
        }
        case 'profit-asc': {
          const aFinal = Math.max(0, (Number(a.price) || 0) - (Number(a.discount) || 0));
          const bFinal = Math.max(0, (Number(b.price) || 0) - (Number(b.discount) || 0));
          const aProfit = aFinal - (Number(a.cost) || 0);
          const bProfit = bFinal - (Number(b.cost) || 0);
          return aProfit - bProfit;
        }
        case 'name-asc':
          return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
        case 'name-desc':
          return b.name.localeCompare(a.name, 'es', { sensitivity: 'base' });
        case 'code-asc':
          return a.code.localeCompare(b.code, 'es', { sensitivity: 'base', numeric: true });
        case 'code-desc':
          return b.code.localeCompare(a.code, 'es', { sensitivity: 'base', numeric: true });
        case 'default':
        default:
          return 0;
      }
    });
  }, [inventory, deferredSearch, selectedCategory, selectedSupplier, sortOption]);

  // Financial & Profit summary for currently filtered inventory
  const inventoryFinancialSummary = React.useMemo(() => {
    let totalCost = 0;
    let totalRetail = 0;
    let totalUnits = 0;
    filteredInventory.forEach((item) => {
      const st = Math.max(0, Number(item.stock) || 0);
      const co = Number(item.cost) || 0;
      const pr = Number(item.price) || 0;
      const disc = Math.min(pr, Math.max(0, Number(item.discount) || 0));
      const finalPrice = Math.max(0, pr - disc);
      totalUnits += st;
      totalCost += st * co;
      totalRetail += st * finalPrice;
    });
    const totalProfit = totalRetail - totalCost;
    const marginPct = totalRetail > 0 ? (totalProfit / totalRetail) * 100 : 0;
    return { totalUnits, totalCost, totalRetail, totalProfit, marginPct };
  }, [filteredInventory]);

  // Paginated subset to render only active page in DOM
  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredInventory.length / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedInventory = React.useMemo(() => {
    if (pageSize === 'all') return filteredInventory;
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredInventory.slice(start, start + pageSize);
  }, [filteredInventory, safeCurrentPage, pageSize]);

  // Extract unique cleaned categories (prevents duplicates like "MESAS " and "MESAS")
  const categories = React.useMemo(() => {
    const map = new Map<string, string>();
    inventory.forEach((item) => {
      const cleaned = cleanCategoryName(item.category);
      if (!cleaned) return;
      const key = normalizeSearchText(cleaned);
      if (key && !map.has(key)) {
        map.set(key, cleaned);
      }
    });
    if (map.size === 0) {
      ['Ropa', 'Calzado', 'Accesorios', 'General'].forEach((def) =>
        map.set(normalizeSearchText(def), def)
      );
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }, [inventory]);

  // Extract unique supplier names from both `suppliers` collection and `inventory` items
  const availableSupplierNames = React.useMemo(() => {
    const map = new Map<string, string>();
    suppliers.forEach((sup) => {
      const cleaned = (sup.name || '').trim();
      if (!cleaned) return;
      const key = normalizeSearchText(cleaned);
      if (key && !map.has(key)) {
        map.set(key, cleaned);
      }
    });
    inventory.forEach((item) => {
      const cleaned = (item.supplier || '').trim();
      if (!cleaned) return;
      const key = normalizeSearchText(cleaned);
      if (key && !map.has(key)) {
        map.set(key, cleaned);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }, [suppliers, inventory]);

  // Direct Export of Filtered Inventory to organized Excel (.xlsx)
  const handleExportInventoryExcel = () => {
    if (filteredInventory.length === 0) {
      showToast?.('No hay productos con los filtros actuales para exportar a Excel.', 'warning');
      return;
    }

    const storeTitle = (storeSettings?.storeName || 'Tienda Gosén').toUpperCase();
    const emittedAt = new Date().toLocaleString('es-HN');

    const sheetAoA: (string | number)[][] = [
      [`${storeTitle} — REPORTE DE INVENTARIO VALORIZADO Y CATÁLOGO DE PRODUCTOS`],
      [
        `Fecha de Emisión: ${emittedAt}   |   Productos: ${filteredInventory.length}   |   Unidades Totales: ${inventoryFinancialSummary.totalUnits}`,
      ],
      [
        `Costo Total Stock: L. ${inventoryFinancialSummary.totalCost.toFixed(2)}   |   Valor Venta Total: L. ${inventoryFinancialSummary.totalRetail.toFixed(2)}   |   Ganancia Potencial: L. ${inventoryFinancialSummary.totalProfit.toFixed(2)}`,
      ],
      [],
      [
        'N°',
        'CÓDIGO / SKU',
        'NOMBRE DEL ARTÍCULO',
        'CATEGORÍA',
        'TALLA / MEDIDA',
        'PROVEEDOR',
        'STOCK (UNIDS)',
        'PRECIO COSTO (L)',
        'PRECIO VENTA (L)',
        'DESCUENTO (L)',
        'PRECIO FINAL (L)',
        'GANANCIA UNIT. (L)',
        'MARGEN (%)',
        'VALOR COSTO TOTAL (L)',
        'VALOR VENTA TOTAL (L)',
      ],
    ];

    filteredInventory.forEach((item, idx) => {
      const stock = Math.max(0, Number(item.stock) || 0);
      const cost = Number(item.cost) || 0;
      const price = Number(item.price) || 0;
      const discount = Math.min(price, Math.max(0, Number(item.discount) || 0));
      const finalPrice = Math.max(0, price - discount);
      const unitProfit = finalPrice - cost;
      const margin = finalPrice > 0 ? (unitProfit / finalPrice) * 100 : 0;

      sheetAoA.push([
        idx + 1,
        item.code || '-',
        item.name || '-',
        item.category || 'General',
        item.size || '-',
        item.supplier || '-',
        stock,
        Number(cost.toFixed(2)),
        Number(price.toFixed(2)),
        Number(discount.toFixed(2)),
        Number(finalPrice.toFixed(2)),
        Number(unitProfit.toFixed(2)),
        `${margin.toFixed(1)}%`,
        Number((stock * cost).toFixed(2)),
        Number((stock * finalPrice).toFixed(2)),
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(sheetAoA);

    worksheet['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 14 } },
    ];

    worksheet['!autofilter'] = {
      ref: `A5:O${sheetAoA.length}`,
    };

    worksheet['!cols'] = [
      { wch: 6 },  // N°
      { wch: 16 }, // CÓDIGO / SKU
      { wch: 34 }, // NOMBRE DEL ARTÍCULO
      { wch: 16 }, // CATEGORÍA
      { wch: 14 }, // TALLA / MEDIDA
      { wch: 24 }, // PROVEEDOR
      { wch: 14 }, // STOCK (UNIDS)
      { wch: 16 }, // PRECIO COSTO (L)
      { wch: 16 }, // PRECIO VENTA (L)
      { wch: 15 }, // DESCUENTO (L)
      { wch: 16 }, // PRECIO FINAL (L)
      { wch: 18 }, // GANANCIA UNIT. (L)
      { wch: 13 }, // MARGEN (%)
      { wch: 20 }, // VALOR COSTO TOTAL (L)
      { wch: 20 }, // VALOR VENTA TOTAL (L)
    ];

    worksheet['!rows'] = [
      { hpt: 26 },
      { hpt: 20 },
      { hpt: 20 },
      { hpt: 12 },
      { hpt: 26 },
      ...filteredInventory.map(() => ({ hpt: 22 })),
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Inventario Valorizado');
    XLSX.writeFile(
      workbook,
      `Inventario_Valorizado_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    showToast?.('Excel (.xlsx) de inventario exportado con todas las columnas ordenadas.', 'success');
  };

  return (
    <div className="flex-1 min-h-0 h-full w-full overflow-y-auto scroll-container p-3 sm:p-6 space-y-3 sm:space-y-4 pb-20 md:pb-20">
      {/* Header */}
      <header className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3.5">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-800 leading-tight">Catálogo de Productos</h1>
            {maxProducts > 0 && (
              <span
                className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold border ${
                  inventory.length >= maxProducts
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                }`}
              >
                Plan: {inventory.length} / {maxProducts} productos
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Gestiona todos los artículos de la tienda.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 sm:gap-2.5 w-full xl:w-auto">
          <button
            type="button"
            onClick={handleExportInventoryExcel}
            className="min-h-[44px] bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-emerald-700 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            title="Descargar inventario actual en archivo Excel (.xlsx) con columnas ordenadas"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Exportar Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCatalogPdfModal(true)}
            className="min-h-[44px] bg-white text-slate-800 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-50 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer border border-slate-300 whitespace-nowrap"
            title="Crear catálogo imprimible o en PDF organizado por categorías y precios"
          >
            <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Catálogo PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setShowInventoryPrintModal(true)}
            className="min-h-[44px] bg-white text-slate-800 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-50 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer border border-slate-300 whitespace-nowrap"
            title="Imprimir reporte o descargar PDF de inventario valorizado en cualquier impresora"
          >
            <Printer className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Imprimir / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (maxProducts > 0 && inventory.length >= maxProducts) {
                if (showToast) {
                  showToast(
                    `Has alcanzado el límite de tu plan (${inventory.length}/${maxProducts} productos). Contacta al Administrador SaaS para ampliar tu plan.`,
                    'warning'
                  );
                }
                return;
              }
              setIsBulkImportOpen(true);
            }}
            className="min-h-[44px] bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-800 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer border border-slate-800 whitespace-nowrap"
            title="Subir stock o catálogo masivamente desde Excel (.xlsx / .csv) o copiando y pegando"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Carga Masiva Excel</span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="min-h-[44px] bg-indigo-600 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-indigo-700 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nuevo Artículo</span>
          </button>
        </div>
      </header>

      {/* Compact Profit & Valuation Strip for Filtered Inventory */}
      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
          <span>
            Costo Stock:{' '}
            <strong className="text-slate-900 font-bold">
              L. {inventoryFinancialSummary.totalCost.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </span>
          <span className="text-slate-300 hidden sm:inline">·</span>
          <span>
            Valor Venta:{' '}
            <strong className="text-slate-900 font-bold">
              L. {inventoryFinancialSummary.totalRetail.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="text-slate-600">Ganancia Potencial:</span>
          <strong className="text-emerald-700 font-extrabold text-xs sm:text-sm">
            + L. {inventoryFinancialSummary.totalProfit.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </strong>
          <span className="text-slate-400 font-medium">
            ({inventoryFinancialSummary.marginPct.toFixed(1)}%)
          </span>
        </div>
      </div>

      {/* Main card table container */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200">
        {/* Search & Filter Bar */}
        <div className="p-4 border-b border-slate-100 bg-slate-50 flex flex-col sm:flex-row gap-4">
          <div className="flex flex-1 bg-white rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 ring-emerald-500/20 focus-within:border-emerald-500 transition-all">
            <span className="p-3 text-slate-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Buscar por código/SKU, nombre, categoría, proveedor o medida..."
              className="py-2.5 pr-4 outline-none w-full text-sm bg-transparent"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setCurrentPage(1);
                }}
                className="p-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2.5">
            {/* Category filter */}
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="border border-slate-200 rounded-xl px-3 sm:px-3.5 py-2.5 text-xs sm:text-sm bg-white outline-none cursor-pointer hover:border-slate-300 font-medium text-slate-700 w-full"
            >
              <option value="all">Categorías (Todas)</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {/* Supplier filter */}
            <select
              value={selectedSupplier}
              onChange={(e) => {
                setSelectedSupplier(e.target.value);
                setCurrentPage(1);
              }}
              className="border border-slate-200 rounded-xl px-3 sm:px-3.5 py-2.5 text-xs sm:text-sm bg-white outline-none cursor-pointer hover:border-slate-300 font-medium text-slate-700 w-full"
            >
              <option value="all">Proveedores (Todos)</option>
              {availableSupplierNames.map((supName) => (
                <option key={supName} value={supName}>
                  {supName}
                </option>
              ))}
            </select>

            {/* Sort Order Selector (Mayor a Menor, etc.) */}
            <div className="col-span-2 sm:col-span-1 relative flex items-center">
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value as any)}
                className="border border-slate-200 rounded-xl px-3 sm:px-3.5 py-2.5 text-xs sm:text-sm bg-white outline-none cursor-pointer hover:border-slate-300 font-semibold text-emerald-800 w-full focus:ring-2 focus:ring-emerald-500/20"
                title="Ordenar artículos en el inventario"
              >
                <option value="stock-desc">📦 Stock: Mayor a Menor</option>
                <option value="stock-asc">📦 Stock: Menor a Mayor</option>
                <option value="profit-desc">📈 Ganancia: Mayor a Menor</option>
                <option value="profit-asc">📉 Ganancia: Menor a Mayor</option>
                <option value="price-desc">💰 Precio: Mayor a Menor</option>
                <option value="price-asc">💰 Precio: Menor a Mayor</option>
                <option value="cost-desc">🏷️ Costo: Mayor a Menor</option>
                <option value="cost-asc">🏷️ Costo: Menor a Mayor</option>
                <option value="name-asc">🔤 Nombre: A - Z</option>
                <option value="name-desc">🔤 Nombre: Z - A</option>
                <option value="code-asc">🔢 Código / SKU: A - Z</option>
                <option value="default">📋 Predeterminado</option>
              </select>
            </div>
          </div>
        </div>

        {/* Quick Sort / Active indicator bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-100/70 border-b border-slate-200 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400 font-semibold flex items-center gap-1 mr-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <span>Ordenar rápido:</span>
            </span>

            <button
              type="button"
              onClick={() => setSortOption((prev) => (prev === 'stock-desc' ? 'stock-asc' : 'stock-desc'))}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                sortOption === 'stock-desc'
                  ? 'bg-emerald-600 text-white shadow-2xs font-bold'
                  : sortOption === 'stock-asc'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold'
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <span>Stock: {sortOption === 'stock-desc' ? 'Mayor a Menor ↓' : sortOption === 'stock-asc' ? 'Menor a Mayor ↑' : 'Mayor a Menor'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSortOption((prev) => (prev === 'price-desc' ? 'price-asc' : 'price-desc'))}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                sortOption === 'price-desc'
                  ? 'bg-emerald-600 text-white shadow-2xs font-bold'
                  : sortOption === 'price-asc'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold'
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <span>Precio: {sortOption === 'price-desc' ? 'Mayor a Menor ↓' : sortOption === 'price-asc' ? 'Menor a Mayor ↑' : 'Mayor a Menor'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSortOption((prev) => (prev === 'profit-desc' ? 'profit-asc' : 'profit-desc'))}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                sortOption === 'profit-desc'
                  ? 'bg-emerald-600 text-white shadow-2xs font-bold'
                  : sortOption === 'profit-asc'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold'
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              <span>Ganancia: {sortOption === 'profit-desc' ? 'Mayor a Menor ↓' : sortOption === 'profit-asc' ? 'Menor a Mayor ↑' : 'Mayor a Menor'}</span>
            </button>
          </div>

          <span className="text-slate-400 font-medium">
            {isLoading ? (
              <span className="inline-block h-4 w-20 animate-pulse bg-gray-200 rounded-md align-middle" />
            ) : (
              `${filteredInventory.length} ${filteredInventory.length === 1 ? 'artículo' : 'artículos'}`
            )}
          </span>
        </div>

        {/* Mobile Product Cards List (< sm) */}
        {isLoading ? (
          <InventoryMobileCardSkeleton count={6} />
        ) : (
          <div className="sm:hidden p-2.5 space-y-2.5">
            {filteredInventory.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2.5">
                <Box className="w-10 h-10 mx-auto mb-1 opacity-30" />
                <p className="font-medium text-sm">No se encontraron artículos con los filtros aplicados.</p>
                {hasSearchMatchesInOtherFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      setSelectedSupplier('all');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    <span>Mostrar coincidencias en todas las categorías</span>
                  </button>
                )}
              </div>
            ) : (
              paginatedInventory.map((item) => {
              const stockNumber = Number(item.stock) || 0;
              const stockColor =
                stockNumber <= 0
                  ? 'text-red-700 bg-red-100'
                  : stockNumber <= 3
                  ? 'text-orange-700 bg-orange-100'
                  : 'text-emerald-800 bg-emerald-100';

              return (
                <div
                  key={item.id}
                  className="p-3 bg-white border border-slate-200/90 rounded-xl shadow-2xs space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      <AdaptiveImage
                        src={item.img}
                        secondarySrc={item.img2}
                        alt={item.name}
                        variant="product"
                        enableZoom
                        compactGalleryControls
                        fallback={<Box className="w-6 h-6 text-slate-300" />}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-slate-900 text-sm leading-snug">
                        {item.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                        <span className="font-mono font-bold bg-slate-100 px-1.5 py-0.2 rounded text-slate-700">
                          {item.code}
                        </span>
                        {item.size && (
                          <span className="bg-slate-100 px-1.5 py-0.2 rounded font-medium text-slate-700">
                            Talla: {item.size}
                          </span>
                        )}
                        <span className="text-slate-400">· {item.category}</span>
                      </div>
                      {getProductColors(item).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {getProductColors(item).map((colName) => {
                            const sw = resolveColorSwatch(colName);
                            const colQty = getProductColorStock(item, colName);
                            return (
                              <span
                                key={colName}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${
                                  colQty === 0
                                    ? 'bg-rose-50/80 border-rose-200 text-rose-700'
                                    : 'bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 border"
                                  style={{
                                    background: sw.hex,
                                    borderColor: sw.borderHex,
                                  }}
                                />
                                <span>{colName}</span>
                                {colQty !== undefined && (
                                  <span
                                    className={`px-1 rounded-full text-[9px] font-black tabular-nums ${
                                      colQty === 0
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-white text-emerald-700 border border-slate-200'
                                    }`}
                                  >
                                    {colQty}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {item.supplier && (
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          Proveedor: {item.supplier}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Precios y Ganancia en fila completa para evitar saltos de línea */}
                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className="text-sm font-bold text-slate-400 whitespace-nowrap tabular-nums">
                        Costo: L.&nbsp;{Number(item.cost || 0).toFixed(2)}
                      </span>

                      {(Number(item.discount) || 0) > 0 ? (
                        <div className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                          <span className="font-bold text-sm text-emerald-700 whitespace-nowrap">
                            Contado: L.&nbsp;{Math.max(0, Number(item.price || 0) - Number(item.discount || 0)).toFixed(2)}
                          </span>
                          <span className="text-[11px] line-through text-slate-400 whitespace-nowrap">
                            L.&nbsp;{Number(item.price || 0).toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        <span className="font-bold text-sm text-emerald-700 whitespace-nowrap tabular-nums">
                          Contado: L.&nbsp;{Number(item.price || 0).toFixed(2)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(Number(item.discount) || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenQuickDiscount(item)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded cursor-pointer hover:bg-rose-100 whitespace-nowrap"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            <span>Desc: -L.&nbsp;{Number(item.discount).toFixed(2)}</span>
                          </button>
                        )}
                        {Number(item.creditPrice) > 0 && (
                          <span className="text-[10px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded inline-block whitespace-nowrap">
                            Crédito: L.&nbsp;{Number(item.creditPrice).toFixed(2)}
                          </span>
                        )}
                      </div>

                      {(() => {
                        const finalP = Math.max(0, Number(item.price || 0) - Number(item.discount || 0));
                        const unitProfit = finalP - Number(item.cost || 0);
                        const margin = finalP > 0 ? (unitProfit / finalP) * 100 : 0;
                        return (
                          <div
                            className={`text-[11px] font-bold whitespace-nowrap tabular-nums ${
                              unitProfit >= 0 ? 'text-teal-700' : 'text-rose-600'
                            }`}
                          >
                            Ganancia: {unitProfit >= 0 ? '+' : ''}L.&nbsp;{unitProfit.toFixed(2)} ({margin.toFixed(0)}%)
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Controles de Stock y Acciones */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-400">Stock:</span>
                      {inlineStockItemCode === item.code ? (
                        <div className="inline-flex items-center gap-1 bg-white border-2 border-emerald-500 rounded-lg px-1.5 py-0.5 shadow-sm">
                          <input
                            type="number"
                            min="0"
                            autoFocus
                            value={inlineStockInputValue}
                            onChange={(e) => setInlineStockInputValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAdjustStock(item, parseInt(inlineStockInputValue, 10) || 0);
                              } else if (e.key === 'Escape') {
                                setInlineStockItemCode(null);
                              }
                            }}
                            className="w-12 text-center font-bold text-xs text-slate-900 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAdjustStock(item, parseInt(inlineStockInputValue, 10) || 0)
                            }
                            className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                            title="Guardar nuevo stock"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlineStockItemCode(null)}
                            className="p-1 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAdjustStock(item, Math.max(0, stockNumber - 1))
                            }
                            className="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer active:scale-95"
                            title="Restar 1 al stock"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInlineStockItemCode(item.code);
                              setInlineStockInputValue(String(stockNumber));
                            }}
                            className={`inline-flex items-center px-2.5 py-1 rounded-md font-bold text-xs cursor-pointer border border-transparent hover:border-emerald-400 tabular-nums ${stockColor}`}
                            title="Toca para escribir nuevo stock exacto"
                          >
                            {stockNumber} uds
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAdjustStock(item, stockNumber + 1)}
                            className="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer active:scale-95"
                            title="Sumar 1 al stock"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenQuickDiscount(item)}
                        className={`min-w-[40px] min-h-[40px] p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-center active:scale-95 ${
                          (Number(item.discount) || 0) > 0
                            ? 'text-rose-700 bg-rose-100 border-rose-200 hover:bg-rose-200'
                            : 'text-slate-600 hover:text-amber-700 bg-slate-100 border-slate-200/80 hover:bg-amber-50'
                        }`}
                        title="Asignar o cambiar descuento del artículo"
                      >
                        <Percent className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(item)}
                        className="min-w-[40px] min-h-[40px] p-2.5 text-slate-700 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 border border-slate-200/80 rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-95"
                        title="Editar Artículo"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setItemToDelete(item)}
                        className="min-w-[40px] min-h-[40px] p-2.5 text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200/80 rounded-xl transition-all cursor-pointer flex items-center justify-center active:scale-95"
                        title="Eliminar Artículo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        )}

        {/* Desktop / Tablet Table (>= sm) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse whitespace-nowrap">
            <thead className="sticky top-0 bg-slate-50 z-10 shadow-sm">
              <tr className="text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <th
                  onClick={() =>
                    setSortOption((prev) => (prev === 'name-asc' ? 'name-desc' : 'name-asc'))
                  }
                  className="p-4 font-semibold cursor-pointer hover:bg-slate-100 transition-colors select-none"
                  title="Ordenar por nombre alfabéticamente"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Imagen / Info</span>
                    {sortOption === 'name-asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : sortOption === 'name-desc' ? (
                      <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                </th>

                <th
                  onClick={() =>
                    setSortOption((prev) => (prev === 'code-asc' ? 'code-desc' : 'code-asc'))
                  }
                  className="p-4 font-semibold cursor-pointer hover:bg-slate-100 transition-colors select-none"
                  title="Ordenar por código SKU"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Código / SKU</span>
                    {sortOption === 'code-asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : sortOption === 'code-desc' ? (
                      <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                </th>

                <th className="p-4 font-semibold">Proveedor</th>

                <th
                  onClick={() =>
                    setSortOption((prev) =>
                      prev === 'price-desc' ? 'price-asc' : 'price-desc'
                    )
                  }
                  className="p-4 font-semibold text-right cursor-pointer hover:bg-slate-100 transition-colors select-none"
                  title="Ordenar por precio (Mayor a menor / Menor a mayor)"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Costo / Precio</span>
                    {sortOption === 'price-desc' ? (
                      <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : sortOption === 'price-asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                </th>

                <th
                  onClick={() =>
                    setSortOption((prev) =>
                      prev === 'stock-desc' ? 'stock-asc' : 'stock-desc'
                    )
                  }
                  className="p-4 font-semibold text-center cursor-pointer hover:bg-slate-100 transition-colors select-none"
                  title="Ordenar por stock (Mayor a menor / Menor a mayor)"
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>Stock</span>
                    {sortOption === 'stock-desc' ? (
                      <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : sortOption === 'stock-asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                </th>

                <th className="p-4 font-semibold text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="text-sm divide-y divide-slate-100">
              {isLoading ? (
                <InventoryTableRowsSkeleton rows={6} />
              ) : filteredInventory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-400">
                    <Box className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="font-medium">No se encontraron artículos con los filtros aplicados.</p>
                    {hasSearchMatchesInOtherFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('all');
                          setSelectedSupplier('all');
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
                      >
                        <span>Mostrar coincidencias en todas las categorías y proveedores</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedInventory.map((item) => {
                  const stockNumber = Number(item.stock) || 0;
                  const stockColor =
                    stockNumber <= 0
                      ? 'text-red-600 bg-red-50'
                      : stockNumber <= 3
                      ? 'text-orange-600 bg-orange-50'
                      : 'text-emerald-700 bg-emerald-50';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors group">
                      <td className="p-4 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                            <AdaptiveImage
                              src={item.img}
                              secondarySrc={item.img2}
                              alt={item.name}
                              variant="product"
                              enableZoom
                              compactGalleryControls
                              fallback={<Box className="w-5 h-5 text-slate-300" />}
                            />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800 text-sm whitespace-normal max-w-[220px] leading-tight">
                              {item.name}
                              {item.size && (
                                <span className="inline-block ml-1.5 px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded text-xs font-medium">
                                  Talla: {item.size}
                                </span>
                              )}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              <span className="text-xs text-slate-400 font-medium">{item.category}</span>
                              {getProductColors(item).map((colName) => {
                                const sw = resolveColorSwatch(colName);
                                const colQty = getProductColorStock(item, colName);
                                return (
                                  <span
                                    key={colName}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full border text-[10px] font-bold ${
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
                                      <span
                                        className={`px-1 rounded-full text-[9px] font-black tabular-nums ${
                                          colQty === 0
                                            ? 'bg-rose-100 text-rose-700'
                                            : 'bg-white text-emerald-700 border border-slate-200'
                                        }`}
                                      >
                                        {colQty}
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 border-b border-slate-100">
                        <p className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded inline-block">
                          {item.code}
                        </p>
                      </td>
                      <td className="p-4 border-b border-slate-100 text-slate-600 text-sm">
                        {item.supplier || '-'}
                      </td>
                      <td className="p-4 border-b border-slate-100 text-right">
                        <p className="text-sm font-semibold text-slate-400">
                          C: L {Number(item.cost || 0).toFixed(2)}
                        </p>
                        {(Number(item.discount) || 0) > 0 ? (
                          <div className="flex flex-col items-end">
                            <span className="text-xs line-through text-slate-400">
                              V: L {Number(item.price || 0).toFixed(2)}
                            </span>
                            <span className="font-bold text-emerald-700">
                              Final: L {Math.max(0, Number(item.price || 0) - Number(item.discount || 0)).toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenQuickDiscount(item)}
                              className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded cursor-pointer hover:bg-rose-100"
                              title="Clic para modificar descuento asignado"
                            >
                              <Tag className="w-2.5 h-2.5" />
                              <span>
                                Desc: -L {Number(item.discount).toFixed(2)}
                                {item.discountType === 'percent' && item.discountValue
                                  ? ` (${item.discountValue}%)`
                                  : ''}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div>
                            <p className="font-semibold text-slate-800">
                              Contado: L {Number(item.price || 0).toFixed(2)}
                            </p>
                            {Number(item.creditPrice) > 0 && (
                              <p className="text-[11px] font-bold text-amber-700">
                                Crédito: L {Number(item.creditPrice).toFixed(2)}
                              </p>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenQuickDiscount(item)}
                              className="text-[10px] text-slate-400 hover:text-emerald-600 hover:underline cursor-pointer"
                            >
                              + Asignar desc.
                            </button>
                          </div>
                        )}
                        {(() => {
                          const finalP = Math.max(
                            0,
                            Number(item.price || 0) - Number(item.discount || 0)
                          );
                          const unitProfit = finalP - Number(item.cost || 0);
                          const margin = finalP > 0 ? (unitProfit / finalP) * 100 : 0;
                          return (
                            <p
                              className={`text-[11px] font-bold mt-1 ${
                                unitProfit >= 0 ? 'text-teal-700' : 'text-rose-600'
                              }`}
                            >
                              Ganancia: {unitProfit >= 0 ? '+' : ''}L {unitProfit.toFixed(2)} ({margin.toFixed(0)}%)
                            </p>
                          );
                        })()}
                      </td>
                      <td className="p-4 border-b border-slate-100 text-center">
                        {inlineStockItemCode === item.code ? (
                          <div className="inline-flex items-center justify-center gap-1 bg-white border-2 border-emerald-500 rounded-xl px-2 py-1 shadow-sm">
                            <input
                              type="number"
                              min="0"
                              autoFocus
                              value={inlineStockInputValue}
                              onChange={(e) => setInlineStockInputValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleQuickAdjustStock(
                                    item,
                                    parseInt(inlineStockInputValue, 10) || 0
                                  );
                                } else if (e.key === 'Escape') {
                                  setInlineStockItemCode(null);
                                }
                              }}
                              className="w-14 text-center font-extrabold text-sm text-slate-900 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickAdjustStock(
                                  item,
                                  parseInt(inlineStockInputValue, 10) || 0
                                )
                              }
                              className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                              title="Guardar nuevo stock"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineStockItemCode(null)}
                              className="p-1 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
                              title="Cancelar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickAdjustStock(item, Math.max(0, stockNumber - 1))
                              }
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
                              title="Restar 1 unidad al stock"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInlineStockItemCode(item.code);
                                setInlineStockInputValue(String(stockNumber));
                              }}
                              className={`inline-flex items-center justify-center min-w-[3rem] px-2.5 py-1 rounded-lg font-bold text-sm cursor-pointer border border-transparent hover:border-emerald-400 transition-all ${stockColor}`}
                              title="Clic para escribir la cantidad exacta de stock"
                            >
                              {stockNumber}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjustStock(item, stockNumber + 1)}
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
                              title="Sumar 1 unidad al stock"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-4 border-b border-slate-100 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenQuickDiscount(item)}
                            className={`transition-colors p-2 rounded-lg cursor-pointer ${
                              (Number(item.discount) || 0) > 0
                                ? 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                                : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                            }`}
                            title="Establecer descuento al artículo"
                          >
                            <Percent className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(item)}
                            className="text-slate-400 hover:text-blue-600 transition-colors p-2 rounded-lg hover:bg-blue-50 cursor-pointer"
                            title="Editar Artículo"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemToDelete(item)}
                            className="text-slate-400 hover:text-rose-600 transition-colors p-2 rounded-lg hover:bg-rose-50 cursor-pointer"
                            title="Eliminar Artículo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls Bar */}
        {filteredInventory.length > 0 && (
          <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 rounded-b-2xl">
            <div className="flex items-center gap-2">
              <span>
                Mostrando{' '}
                <strong className="text-slate-900">
                  {pageSize === 'all'
                    ? 1
                    : (safeCurrentPage - 1) * pageSize + 1}
                </strong>{' '}
                -{' '}
                <strong className="text-slate-900">
                  {pageSize === 'all'
                    ? filteredInventory.length
                    : Math.min(safeCurrentPage * pageSize, filteredInventory.length)}
                </strong>{' '}
                de <strong className="text-slate-900">{filteredInventory.length}</strong> artículos
              </span>

              <div className="hidden sm:flex items-center gap-1 ml-3 border-l border-slate-300 pl-3">
                <span className="text-slate-400">Ver:</span>
                {[35, 70, 100].map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      setPageSize(size);
                      setCurrentPage(1);
                    }}
                    className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${
                      pageSize === size
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {size}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPageSize('all');
                    setCurrentPage(1);
                  }}
                  className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${
                    pageSize === 'all'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Todos
                </button>
              </div>
            </div>

            {pageSize !== 'all' && totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(Math.max(1, safeCurrentPage - 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>

                <span className="px-2 font-bold text-slate-800">
                  Página {safeCurrentPage} de {totalPages}
                </span>

                <button
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Agregar / Editar Producto */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/55 flex items-center justify-center z-50 backdrop-blur-xs px-3 pt-3 pb-6 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[84dvh] sm:max-h-[90dvh] overflow-hidden">
            {/* Modal Header + Integrated Tab Bar */}
            <div className="px-5 sm:px-6 pt-5 pb-0 border-b border-slate-200 bg-white shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                    {editingProduct ? 'Editar Artículo' : 'Agregar Nuevo Artículo'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                    {editingProduct
                      ? `${editingProduct.name} · SKU ${editingProduct.code} · Stock actual: ${editingProduct.stock} uds`
                      : 'Completa los datos principales y configura bodegas, variantes o fotos en las pestañas.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors w-8 h-8 flex items-center justify-center rounded-lg cursor-pointer shrink-0"
                  title="Cerrar ventana"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Clean Single-Line Navigation Tabs */}
              <div
                className="flex items-center gap-1 mt-4 -mb-px overflow-x-auto no-scrollbar"
                role="tablist"
                aria-label="Secciones del artículo"
              >
                {(() => {
                  const photoCount = [formData.img, formData.img2].filter((u) =>
                    Boolean(u && u.trim())
                  ).length;
                  const activeWhObj = activeWarehouses.find(
                    (w) => w.id === formData.targetWarehouseId
                  );
                  const tabs: Array<{
                    id: 'general' | 'bodegas' | 'variantes' | 'sku' | 'fotos';
                    label: string;
                    meta?: string;
                    icon: React.ReactNode;
                  }> = [
                    {
                      id: 'general',
                      label: 'General',
                      icon: <Box className="w-3.5 h-3.5 shrink-0" />,
                    },
                    {
                      id: 'bodegas',
                      label: 'Bodegas',
                      meta: activeWhObj ? activeWhObj.code : undefined,
                      icon: <Boxes className="w-3.5 h-3.5 shrink-0" />,
                    },
                    {
                      id: 'variantes',
                      label: 'Colores y Desc.',
                      meta:
                        formData.colors.length > 0 || computedFormDiscount > 0
                          ? `${formData.colors.length > 0 ? formData.colors.length : ''}${
                              formData.colors.length > 0 && computedFormDiscount > 0 ? ' · ' : ''
                            }${computedFormDiscount > 0 ? 'Desc.' : ''}`
                          : undefined,
                      icon: <Palette className="w-3.5 h-3.5 shrink-0" />,
                    },
                    {
                      id: 'sku',
                      label: 'SKU Auto',
                      meta: seqSkuConfig.enabled ? 'Activo' : undefined,
                      icon: <Barcode className="w-3.5 h-3.5 shrink-0" />,
                    },
                    {
                      id: 'fotos',
                      label: 'Fotos',
                      meta: photoCount > 0 ? `${photoCount}/2` : undefined,
                      icon: <Images className="w-3.5 h-3.5 shrink-0" />,
                    },
                  ];

                  return tabs.map((tab) => {
                    const isActive = productModalTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setProductModalTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-[13px] border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'border-emerald-600 text-emerald-700 font-semibold'
                            : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300 font-medium'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                        {tab.meta && (
                          <span
                            className={`text-[11px] font-normal tabular-nums ${
                              isActive ? 'text-emerald-600/80' : 'text-slate-400'
                            }`}
                          >
                            ({tab.meta})
                          </span>
                        )}
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Scrollable Form Body */}
            <form
              id="product-modal-form"
              onSubmit={handleSubmit}
              noValidate
              className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5"
            >
                {/* TAB 1: GENERAL Y PRECIOS */}
                {productModalTab === 'general' && (
                  <div className="space-y-6">
                    {/* Identificación del artículo */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                        <div className="sm:col-span-9">
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Nombre del Artículo *
                          </label>
                          <input
                            type="text"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Ej. Camiseta Básica Algodón"
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm text-slate-900 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Talla / Medida
                          </label>
                          <input
                            type="text"
                            value={formData.size}
                            onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                            placeholder="Ej. M, 42"
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm text-slate-900 bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="flex justify-between items-center mb-1.5">
                            <label className="block text-xs font-semibold text-slate-600">
                              Categoría *
                            </label>
                            <button
                              type="button"
                              onClick={() => setIsCustomCategoryMode(!isCustomCategoryMode)}
                              className="text-xs text-emerald-600 hover:text-emerald-700 font-semibold hover:underline cursor-pointer"
                            >
                              {isCustomCategoryMode ? 'Usar lista' : '+ Nueva manual'}
                            </button>
                          </div>

                          {isCustomCategoryMode ? (
                            <div>
                              <input
                                type="text"
                                list="categories-datalist"
                                value={formData.category}
                                onChange={(e) =>
                                  setFormData({ ...formData, category: e.target.value })
                                }
                                placeholder="Escribe el nombre de la categoría..."
                                className="w-full px-3.5 py-2.5 border border-emerald-500 ring-2 ring-emerald-500/15 rounded-xl outline-none text-sm bg-white font-medium text-slate-900"
                                autoFocus
                              />
                              <datalist id="categories-datalist">
                                {categories.map((c) => (
                                  <option key={c} value={c} />
                                ))}
                              </datalist>
                            </div>
                          ) : (
                            <select
                              value={
                                categories.includes(formData.category)
                                  ? formData.category
                                  : '__custom__'
                              }
                              onChange={(e) => {
                                if (e.target.value === '__custom__') {
                                  setIsCustomCategoryMode(true);
                                } else {
                                  setFormData({ ...formData, category: e.target.value });
                                }
                              }}
                              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm bg-white font-medium text-slate-800"
                            >
                              {categories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                              {!categories.includes(formData.category) && formData.category && (
                                <option value={formData.category}>{formData.category}</option>
                              )}
                              <option value="__custom__">+ Escribir nueva categoría...</option>
                            </select>
                          )}
                        </div>

                        <div>
                          <div className="flex justify-between items-center mb-1.5">
                            <label className="block text-xs font-semibold text-slate-600">
                              Proveedor
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                handleCloseModal();
                                onOpenSupplierModal();
                              }}
                              className="text-emerald-600 hover:text-emerald-700 hover:underline text-xs font-semibold cursor-pointer"
                            >
                              + Nuevo proveedor
                            </button>
                          </div>
                          <select
                            value={formData.supplier}
                            onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm bg-white text-slate-800"
                          >
                            <option value="">-- Seleccionar Proveedor --</option>
                            {availableSupplierNames.map((supName) => (
                              <option key={supName} value={supName}>
                                {supName}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Código / SKU compacto */}
                      <div>
                        <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
                          <label className="text-xs font-semibold text-slate-600">
                            Código de Barra / SKU *
                          </label>
                          <div className="flex items-center gap-3 text-xs">
                            <button
                              type="button"
                              onClick={handleAutoGenerateCode}
                              className="text-emerald-700 hover:text-emerald-800 font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                              title="Asignar siguiente SKU corrido ascendente"
                            >
                              <Barcode className="w-3.5 h-3.5" />
                              <span className="tabular-nums">
                                Asignar SKU ({nextSequentialInfo.nextCode})
                              </span>
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setProductModalTab('sku')}
                              className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer hover:underline"
                            >
                              Configurar SKU automático
                            </button>
                          </div>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                            <Barcode className="w-4 h-4" />
                          </span>
                          <input
                            type="text"
                            value={formData.code}
                            onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                            placeholder="Escanea el código o usa Asignar SKU"
                            className="w-full py-2.5 pl-10 pr-3.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-mono font-bold text-slate-900 bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Inventario y Precios */}
                    <div className="pt-5 border-t border-slate-200 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Precios e Inventario
                        </h3>
                        {activeWarehouses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setProductModalTab('bodegas')}
                            className="text-xs text-slate-500 hover:text-emerald-700 font-medium cursor-pointer flex items-center gap-1"
                          >
                            <Boxes className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              Bodega destino:{' '}
                              <strong className="text-slate-700">
                                {activeWarehouses.find((w) => w.id === formData.targetWarehouseId)
                                  ?.name || 'Principal'}
                              </strong>
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Costo Unit. (L)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={formData.cost}
                            onChange={(e) =>
                              setFormData({ ...formData, cost: parseFloat(e.target.value) || 0 })
                            }
                            placeholder="0.00"
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm tabular-nums text-slate-900 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Precio Contado (L) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={formData.price}
                            onChange={(e) =>
                              setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })
                            }
                            placeholder="0.00"
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-semibold tabular-nums text-slate-900 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Precio Crédito (L)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={formData.creditPrice || ''}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                creditPrice: parseFloat(e.target.value) || 0,
                              })
                            }
                            placeholder="Opcional"
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 outline-none text-sm font-semibold tabular-nums text-slate-900 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                            Stock Total
                          </label>
                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                const nextVal = Math.max(0, (Number(formData.stock) || 0) - 1);
                                setFormData((prev) => {
                                  const nextColorStocks =
                                    prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0
                                      ? { [prev.colors[0]]: nextVal }
                                      : prev.colorStocks;
                                  if (prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0) {
                                    setColorStockInputs({ [prev.colors[0]]: String(nextVal) });
                                  }
                                  return { ...prev, stock: nextVal, colorStocks: nextColorStocks };
                                });
                                setModalStockInputText(String(nextVal));
                              }}
                              className="px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-r-0 rounded-l-xl font-bold text-slate-700 text-sm cursor-pointer transition-colors"
                              title="Disminuir stock en 1"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={modalStockInputText}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setModalStockInputText(raw);
                                const parsed = parseInt(raw, 10);
                                const clean = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
                                setFormData((prev) => {
                                  const nextColorStocks =
                                    prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0
                                      ? { [prev.colors[0]]: clean }
                                      : prev.colorStocks;
                                  if (prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0) {
                                    setColorStockInputs({ [prev.colors[0]]: String(clean) });
                                  }
                                  return {
                                    ...prev,
                                    stock: clean,
                                    colorStocks: nextColorStocks,
                                  };
                                });
                              }}
                              onBlur={() => {
                                const parsed = parseInt(modalStockInputText, 10);
                                const clean = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
                                setModalStockInputText(String(clean));
                                setFormData((prev) => ({ ...prev, stock: clean }));
                              }}
                              className="w-full py-2.5 border border-slate-300 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-bold text-center tabular-nums text-slate-900 bg-white min-w-0"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextVal = Math.max(0, (Number(formData.stock) || 0) + 1);
                                setFormData((prev) => {
                                  const nextColorStocks =
                                    prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0
                                      ? { [prev.colors[0]]: nextVal }
                                      : prev.colorStocks;
                                  if (prev.colors.length === 1 && Object.keys(prev.colorStocks || {}).length > 0) {
                                    setColorStockInputs({ [prev.colors[0]]: String(nextVal) });
                                  }
                                  return { ...prev, stock: nextVal, colorStocks: nextColorStocks };
                                });
                                setModalStockInputText(String(nextVal));
                              }}
                              className="px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-l-0 rounded-r-xl font-bold text-slate-700 text-sm cursor-pointer transition-colors"
                              title="Aumentar stock en 1"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Quick Inline Per-Color Stock Breakdown in General Tab */}
                      {formData.colors.length > 0 ? (
                        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Palette className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="text-xs font-bold text-slate-800">
                                Cantidad disponible por color
                              </span>
                              {Object.keys(formData.colorStocks || {}).length > 0 && (
                                <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                                  · Suma: {sumColorStocks(formData.colorStocks)} uds
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setProductModalTab('variantes')}
                              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Gestionar colores
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {formData.colors.map((colName) => {
                              const sw = resolveColorSwatch(colName);
                              const existingVal =
                                colorStockInputs[colName] !== undefined
                                  ? colorStockInputs[colName]
                                  : formData.colorStocks[colName] !== undefined
                                  ? String(formData.colorStocks[colName])
                                  : '0';
                              const numericVal = Math.max(
                                0,
                                parseInt(existingVal, 10) || 0
                              );
                              return (
                                <div
                                  key={colName}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="w-3 h-3 rounded-full shrink-0 border"
                                      style={{
                                        background: sw.hex,
                                        borderColor: sw.borderHex,
                                      }}
                                    />
                                    <span className="text-xs font-semibold text-slate-800 truncate">
                                      {colName}
                                    </span>
                                  </div>
                                  <div className="flex items-center shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSetColorStockValue(
                                          colName,
                                          String(Math.max(0, numericVal - 1))
                                        )
                                      }
                                      className="w-6 h-7 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-r-0 rounded-l-md font-bold text-slate-700 text-xs cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min="0"
                                      value={existingVal}
                                      onFocus={(e) => e.target.select()}
                                      onChange={(e) =>
                                        handleSetColorStockValue(colName, e.target.value)
                                      }
                                      onBlur={() => handleBlurColorStockInput(colName)}
                                      className="w-12 h-7 border border-slate-300 text-center text-xs font-bold tabular-nums text-slate-900 bg-white outline-none focus:border-emerald-600"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSetColorStockValue(
                                          colName,
                                          String(numericVal + 1)
                                        )
                                      }
                                      className="w-6 h-7 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-l-0 rounded-r-md font-bold text-slate-700 text-xs cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/50">
                          <span className="text-xs text-slate-500">
                            ¿Este artículo viene en varios colores?
                          </span>
                          <button
                            type="button"
                            onClick={() => setProductModalTab('variantes')}
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer flex items-center gap-1 shrink-0"
                          >
                            <Palette className="w-3.5 h-3.5" />
                            <span>Agregar colores y stock por color</span>
                          </button>
                        </div>
                      )}

                      {/* Quiet Live Margin & Quick-Access Strip */}
                      {(() => {
                        const unitCost = Number(formData.cost) || 0;
                        const finalUnitPrice = Math.max(
                          0,
                          (Number(formData.price) || 0) - computedFormDiscount
                        );
                        const unitProfit = finalUnitPrice - unitCost;
                        const profitMarginPct =
                          finalUnitPrice > 0 ? (unitProfit / finalUnitPrice) * 100 : 0;
                        const stockQty = Math.max(0, Number(formData.stock) || 0);
                        const totalStockProfit = unitProfit * stockQty;
                        const isPositive = unitProfit >= 0;

                        return (
                          <div
                            className={`px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs tabular-nums ${
                              isPositive
                                ? 'bg-slate-50 border-slate-200 text-slate-700'
                                : 'bg-rose-50/70 border-rose-200 text-rose-700'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                              <div className="flex items-center gap-1.5 font-medium">
                                <TrendingUp
                                  className={`w-3.5 h-3.5 ${
                                    isPositive ? 'text-emerald-600' : 'text-rose-600'
                                  }`}
                                />
                                <span>Ganancia c/u:</span>
                                <strong
                                  className={`font-bold ${
                                    isPositive ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {isPositive ? '+' : ''}L. {unitProfit.toFixed(2)} (
                                  {profitMarginPct.toFixed(1)}%)
                                </strong>
                              </div>
                              <span className="text-slate-300 hidden sm:inline">|</span>
                              <div className="text-slate-500">
                                Utilidad total ({stockQty} uds):{' '}
                                <strong className="text-slate-800 font-semibold">
                                  {totalStockProfit >= 0 ? '+' : ''}L. {totalStockProfit.toFixed(2)}
                                </strong>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 text-slate-500">
                              {computedFormDiscount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setProductModalTab('variantes')}
                                  className="text-rose-600 font-semibold hover:underline cursor-pointer"
                                >
                                  Desc: -L. {computedFormDiscount.toFixed(2)}
                                </button>
                              )}
                              {formData.colors.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setProductModalTab('variantes')}
                                  className="text-slate-600 font-medium hover:underline cursor-pointer"
                                >
                                  {formData.colors.length}{' '}
                                  {formData.colors.length === 1 ? 'color' : 'colores'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* TAB 2: BODEGAS Y EXISTENCIAS */}
                {productModalTab === 'bodegas' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Control de Bodega y Existencias
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Selecciona la bodega donde se aplicará el ingreso inicial o cualquier ajuste
                        al stock total del artículo.
                      </p>
                    </div>

                    {activeWarehouses.length > 0 ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                          <div className="sm:col-span-8">
                            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                              {editingProduct
                                ? 'Bodega donde se aplica el ajuste de stock'
                                : 'Bodega de ingreso inicial'}
                            </label>
                            <select
                              value={formData.targetWarehouseId}
                              onChange={(e) =>
                                setFormData({ ...formData, targetWarehouseId: e.target.value })
                              }
                              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-semibold bg-white text-slate-800"
                            >
                              {activeWarehouses.map((wh) => {
                                const currentWhQty = editingProduct
                                  ? getProductStockInWarehouse(
                                      editingProduct,
                                      wh.id,
                                      activeWarehouses
                                    )
                                  : null;
                                return (
                                  <option key={wh.id} value={wh.id}>
                                    {wh.name} ({wh.code})
                                    {wh.isMainSalesFloor ? ' — Sala de Ventas' : ' — Almacén'}
                                    {currentWhQty !== null ? ` · Actual: ${currentWhQty} uds` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                              Stock total a guardar
                            </label>
                            <div className="flex items-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextVal = Math.max(0, (Number(formData.stock) || 0) - 1);
                                  setFormData({ ...formData, stock: nextVal });
                                  setModalStockInputText(String(nextVal));
                                }}
                                className="px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-r-0 rounded-l-xl font-bold text-slate-700 text-sm cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                min="0"
                                value={modalStockInputText}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setModalStockInputText(raw);
                                  const parsed = parseInt(raw, 10);
                                  setFormData({
                                    ...formData,
                                    stock: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                                  });
                                }}
                                onBlur={() => {
                                  const parsed = parseInt(modalStockInputText, 10);
                                  const clean = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
                                  setModalStockInputText(String(clean));
                                  setFormData((prev) => ({ ...prev, stock: clean }));
                                }}
                                className="w-full py-2.5 border border-slate-300 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-bold text-center tabular-nums text-slate-900 bg-white min-w-0"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextVal = Math.max(0, (Number(formData.stock) || 0) + 1);
                                  setFormData({ ...formData, stock: nextVal });
                                  setModalStockInputText(String(nextVal));
                                }}
                                className="px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-l-0 rounded-r-xl font-bold text-slate-700 text-sm cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Mobile Clean Warehouse List (< sm) — all stock visible without horizontal clipping */}
                        <div className="sm:hidden border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
                          {activeWarehouses.map((wh) => {
                            const isTarget = wh.id === formData.targetWarehouseId;
                            const savedQty = editingProduct
                              ? getProductStockInWarehouse(
                                  editingProduct,
                                  wh.id,
                                  activeWarehouses
                                )
                              : isTarget
                              ? Math.max(0, Number(formData.stock) || 0)
                              : 0;

                            return (
                              <button
                                key={wh.id}
                                type="button"
                                onClick={() =>
                                  setFormData({ ...formData, targetWarehouseId: wh.id })
                                }
                                className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                  isTarget ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    <span className="text-sm font-semibold text-slate-900 truncate">
                                      {wh.name}
                                    </span>
                                    {isTarget && (
                                      <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                                        · Destino
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5">
                                    <span className="font-mono">{wh.code}</span>
                                    <span> · </span>
                                    <span>{wh.isMainSalesFloor ? 'Sala de Ventas' : 'Almacén'}</span>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Existencia
                                  </span>
                                  <span
                                    className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                                      savedQty > 0 ? 'text-slate-900' : 'text-slate-400'
                                    }`}
                                  >
                                    {savedQty} uds
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Tablet/Desktop Tabular Breakdown (>= sm) with horizontal scroll safety */}
                        <div className="hidden sm:block border border-slate-200 rounded-xl overflow-x-auto bg-white">
                          <table className="w-full min-w-[460px] text-left text-xs whitespace-nowrap">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                              <tr>
                                <th className="py-2.5 px-4 font-semibold">Bodega</th>
                                <th className="py-2.5 px-3 font-semibold">Código</th>
                                <th className="py-2.5 px-3 font-semibold">Tipo</th>
                                <th className="py-2.5 px-4 font-semibold text-right">
                                  Existencia guardada
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeWarehouses.map((wh) => {
                                const isTarget = wh.id === formData.targetWarehouseId;
                                const savedQty = editingProduct
                                  ? getProductStockInWarehouse(
                                      editingProduct,
                                      wh.id,
                                      activeWarehouses
                                    )
                                  : isTarget
                                  ? Math.max(0, Number(formData.stock) || 0)
                                  : 0;

                                return (
                                  <tr
                                    key={wh.id}
                                    onClick={() =>
                                      setFormData({ ...formData, targetWarehouseId: wh.id })
                                    }
                                    className={`cursor-pointer transition-colors ${
                                      isTarget ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                                    }`}
                                  >
                                    <td className="py-3 px-4 font-semibold text-slate-800">
                                      <div className="flex items-center gap-2">
                                        <span>{wh.name}</span>
                                        {isTarget && (
                                          <span className="text-[11px] font-semibold text-emerald-700">
                                            · Destino seleccionado
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-3 px-3 font-mono text-slate-500">
                                      {wh.code}
                                    </td>
                                    <td className="py-3 px-3 text-slate-500">
                                      {wh.isMainSalesFloor ? 'Sala de Ventas' : 'Almacén'}
                                    </td>
                                    <td
                                      className={`py-3 px-4 text-right font-bold tabular-nums ${
                                        savedQty > 0 ? 'text-slate-900' : 'text-slate-400'
                                      }`}
                                    >
                                      {savedQty} uds
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : (
                      <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl bg-slate-50">
                        No hay bodegas configuradas para esta tienda.
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: COLORES Y DESCUENTOS */}
                {productModalTab === 'variantes' && (
                  <div className="space-y-6">
                    {/* Colores disponibles y existencias por color */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Colores Disponibles y Stock por Color
                          </h3>
                          <p className="text-xs text-slate-500">
                            Selecciona los colores disponibles e indica cuántas unidades hay de cada color. El stock total se suma automáticamente.
                          </p>
                        </div>
                        {formData.colors.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSelectedColors([])}
                            className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                          >
                            Limpiar ({formData.colors.length})
                          </button>
                        )}
                      </div>

                      {formData.colors.length > 0 && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-700">
                              Existencias por color ({formData.colors.length})
                            </span>
                            <div className="flex items-center gap-3">
                              {Object.keys(formData.colorStocks || {}).length > 0 ? (
                                <span className="font-extrabold text-emerald-700 tabular-nums">
                                  Total sumado: {sumColorStocks(formData.colorStocks)} uds
                                </span>
                              ) : (
                                formData.stock > 0 && (
                                  <span className="text-slate-500 tabular-nums">
                                    Stock actual sin desglosar: {formData.stock} uds
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {formData.colors.map((colName) => {
                              const sw = resolveColorSwatch(colName);
                              const inputVal =
                                colorStockInputs[colName] !== undefined
                                  ? colorStockInputs[colName]
                                  : formData.colorStocks[colName] !== undefined
                                  ? String(formData.colorStocks[colName])
                                  : '0';
                              const numericVal = Math.max(0, parseInt(inputVal, 10) || 0);
                              return (
                                <div
                                  key={colName}
                                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-2xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full shrink-0 border"
                                      style={{
                                        background: sw.hex,
                                        borderColor: sw.borderHex,
                                      }}
                                    />
                                    <span className="text-xs font-bold text-slate-800 truncate">
                                      {colName}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <div className="flex items-center">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSetColorStockValue(
                                            colName,
                                            String(Math.max(0, numericVal - 1))
                                          )
                                        }
                                        className="w-7 h-8 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-r-0 rounded-l-lg font-bold text-slate-700 text-xs cursor-pointer"
                                        title={`Restar 1 de ${colName}`}
                                      >
                                        -
                                      </button>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        value={inputVal}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) =>
                                          handleSetColorStockValue(colName, e.target.value)
                                        }
                                        onBlur={() => handleBlurColorStockInput(colName)}
                                        aria-label={`Cantidad para color ${colName}`}
                                        className="w-14 h-8 border border-slate-300 text-center text-xs font-extrabold tabular-nums text-slate-900 bg-white outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSetColorStockValue(
                                            colName,
                                            String(numericVal + 1)
                                          )
                                        }
                                        className="w-7 h-8 bg-slate-50 hover:bg-slate-100 border border-slate-300 border-l-0 rounded-r-lg font-bold text-slate-700 text-xs cursor-pointer"
                                        title={`Sumar 1 a ${colName}`}
                                      >
                                        +
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSelectedColors(
                                          formData.colors.filter((c) => c !== colName)
                                        )
                                      }
                                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                                      title={`Quitar color ${colName}`}
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {PRESET_PRODUCT_COLORS.map((preset) => {
                          const isSelected = formData.colors.some(
                            (c) => c.toLowerCase() === preset.name.toLowerCase()
                          );
                          return (
                            <button
                              key={preset.name}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  handleUpdateSelectedColors(
                                    formData.colors.filter(
                                      (c) => c.toLowerCase() !== preset.name.toLowerCase()
                                    )
                                  );
                                } else {
                                  handleUpdateSelectedColors([...formData.colors, preset.name]);
                                }
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                              }`}
                            >
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border"
                                style={{
                                  background: preset.hex,
                                  borderColor: preset.borderHex || '#94a3b8',
                                }}
                              />
                              <span>{preset.name}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={customColorDraft}
                          onChange={(e) => setCustomColorDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const clean = customColorDraft.trim();
                              if (clean) {
                                const parts = clean
                                  .split(',')
                                  .map((p) => p.trim())
                                  .filter(Boolean);
                                const nextColors = [...formData.colors];
                                parts.forEach((p) => {
                                  if (!nextColors.some((c) => c.toLowerCase() === p.toLowerCase())) {
                                    nextColors.push(p);
                                  }
                                });
                                handleUpdateSelectedColors(nextColors);
                                setCustomColorDraft('');
                              }
                            }
                          }}
                          placeholder="Escribir otro color (ej. Verde Olivo, Negro/Rojo)..."
                          className="flex-1 px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = customColorDraft.trim();
                            if (!clean) return;
                            const parts = clean
                              .split(',')
                              .map((p) => p.trim())
                              .filter(Boolean);
                            const nextColors = [...formData.colors];
                            parts.forEach((p) => {
                              if (!nextColors.some((c) => c.toLowerCase() === p.toLowerCase())) {
                                nextColors.push(p);
                              }
                            });
                            handleUpdateSelectedColors(nextColors);
                            setCustomColorDraft('');
                          }}
                          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                        >
                          + Agregar
                        </button>
                      </div>
                    </div>

                    {/* Descuento del Artículo */}
                    <div className="pt-5 border-t border-slate-200 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Descuento Asignado al Artículo
                          </h3>
                          <p className="text-xs text-slate-500">
                            Se aplicará automáticamente sobre el precio de contado (L.{' '}
                            {Number(formData.price || 0).toFixed(2)}).
                          </p>
                        </div>
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, discountType: 'fixed' })}
                            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              formData.discountType === 'fixed'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            L. Fijo
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, discountType: 'percent' })}
                            className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              formData.discountType === 'percent'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            % Porcentaje
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-5 relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                            {formData.discountType === 'fixed' ? 'L.' : '%'}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={
                              formData.discountType === 'percent' ? 100 : formData.price || undefined
                            }
                            value={formData.discountValue || ''}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                discountValue: Math.max(0, parseFloat(e.target.value) || 0),
                              })
                            }
                            placeholder="0.00 (Sin descuento)"
                            className="w-full pl-9 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none text-sm font-bold tabular-nums text-slate-800"
                          />
                          {formData.discountValue > 0 && (
                            <button
                              type="button"
                              onClick={() => setFormData({ ...formData, discountValue: 0 })}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Quitar descuento"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="sm:col-span-7 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-slate-400 font-medium mr-1">Rápido:</span>
                          {[5, 10, 15, 20, 30, 50].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                setFormData({
                                  ...formData,
                                  discountType: 'percent',
                                  discountValue: pct,
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg border font-semibold tabular-nums transition-colors cursor-pointer ${
                                formData.discountType === 'percent' &&
                                formData.discountValue === pct
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>

                      {computedFormDiscount > 0 && (
                        <div className="px-4 py-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between text-xs tabular-nums">
                          <div className="space-y-0.5">
                            <span className="text-slate-600 block">
                              Descuento aplicado:{' '}
                              <strong className="text-rose-600">
                                - L. {computedFormDiscount.toFixed(2)}
                              </strong>
                            </span>
                            <span className="text-emerald-900 font-semibold">
                              Precio final de venta al contado
                            </span>
                          </div>
                          <span className="text-base font-extrabold text-emerald-700">
                            L.{' '}
                            {Math.max(
                              0,
                              (Number(formData.price) || 0) - computedFormDiscount
                            ).toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 4: SKU CORRIDO AUTOMÁTICO */}
                {productModalTab === 'sku' && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Generador y Secuencia de SKU
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Configura el consecutivo automático para asignar códigos sin repetir.
                        </p>
                      </div>
                      <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 tabular-nums">
                        Siguiente: {nextSequentialInfo.nextCode}
                      </span>
                    </div>

                    <label className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={seqSkuConfig.enabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          handleUpdateSeqSkuConfig({ enabled }, enabled);
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                      />
                      <div>
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 block">
                          Asignar SKU corrido automáticamente al crear producto nuevo
                        </span>
                        <span className="text-xs text-slate-500">
                          Cada artículo nuevo tomará el siguiente número libre de la secuencia.
                        </span>
                      </div>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Empezar a correr desde # (Ascendente)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={seqSkuConfig.startFrom}
                            onChange={(e) => {
                              const val = e.target.value;
                              handleUpdateSeqSkuConfig({ startFrom: val }, true);
                            }}
                            placeholder="Ej. 1, 001, 100, 1000"
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const computed = computeNextSequentialSku(inventory, seqSkuConfig);
                              setFormData((prev) => ({ ...prev, code: computed.nextCode }));
                              if (showToast) {
                                showToast(
                                  `SKU ${computed.nextCode} aplicado a este artículo.`,
                                  'info'
                                );
                              }
                            }}
                            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                          >
                            Aplicar SKU
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                          Modo de Secuencia Ascendente
                        </label>
                        <select
                          value={seqSkuConfig.sequenceStrategy}
                          onChange={(e) =>
                            handleUpdateSeqSkuConfig(
                              {
                                sequenceStrategy:
                                  e.target.value === 'first_available'
                                    ? 'first_available'
                                    : 'highest_plus_one',
                              },
                              true
                            )
                          }
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-medium text-slate-800 focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 outline-none cursor-pointer"
                        >
                          <option value="highest_plus_one">
                            Continuo Ascendente (Último + 1)
                          </option>
                          <option value="first_available">
                            Desde # Inicial (Usar 1er libre)
                          </option>
                        </select>
                      </div>
                    </div>

                    {/* Quick Presets & Category Code Option */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-slate-500 font-medium mr-1">Inicio rápido:</span>
                        {['1', '001', '100', '500', '1000'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleUpdateSeqSkuConfig({ startFrom: preset }, true)}
                            className={`px-2.5 py-1 rounded-lg font-mono font-semibold border transition-colors cursor-pointer ${
                              seqSkuConfig.startFrom === preset
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            #{preset}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={handleAutoGenerateCategoryCode}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Generar con prefijo de categoría</span>
                      </button>
                    </div>

                    {/* Vista previa del código actual y barras */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          Código actual del artículo
                        </span>
                        <span className="font-mono text-base font-bold text-slate-900">
                          {formData.code.trim() || 'Sin código asignado'}
                        </span>
                      </div>

                      {formData.code.trim() && (
                        <div
                          className="flex items-center gap-2.5 bg-white px-3 py-1.5 rounded-lg border border-slate-200"
                          title={`Código de barras: ${formData.code.trim()}`}
                        >
                          <div className="flex items-center h-6 gap-[1px]">
                            {generateBarcodeBars(formData.code.trim())
                              .slice(0, 32)
                              .map((w, idx) => (
                                <span
                                  key={idx}
                                  className={
                                    idx % 2 === 0
                                      ? 'bg-slate-900 h-full inline-block'
                                      : 'bg-transparent h-full inline-block'
                                  }
                                  style={{ width: `${Math.max(1, w)}px` }}
                                />
                              ))}
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-800 tracking-wider">
                            {formData.code.trim()}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: FOTOS DEL ARTÍCULO */}
                {productModalTab === 'fotos' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Fotografías del Artículo
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Sube hasta 2 imágenes para mostrar el producto en catálogo y ventas.
                        </p>
                      </div>
                      {(formData.img || formData.img2) && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({
                              ...prev,
                              img: prev.img2,
                              img2: prev.img,
                            }))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
                          title="Intercambiar Foto 1 (Principal) con Foto 2 (Secundaria)"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Intercambiar 1 y 2</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200">
                        <ImageUploader
                          label="Foto 1 — Principal (Portada)"
                          value={formData.img}
                          onChange={(url) => setFormData((prev) => ({ ...prev, img: url }))}
                          productCode={`${formData.code || 'PROD'}_1`}
                          isUploading={isUploadingImage}
                          setIsUploading={setIsUploadingImage}
                          showToast={showToast}
                        />
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200">
                        <ImageUploader
                          label="Foto 2 — Secundaria (Otro ángulo o color)"
                          value={formData.img2}
                          onChange={(url) => setFormData((prev) => ({ ...prev, img2: url }))}
                          productCode={`${formData.code || 'PROD'}_2`}
                          isUploading={isUploadingImage2}
                          setIsUploading={setIsUploadingImage2}
                          showToast={showToast}
                        />
                      </div>
                    </div>
                  </div>
                )}
            </form>

            {/* Pinned Modal Footer (Always Visible & Tappable Above Mobile Chrome) */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
              {editingProduct ? (
                <button
                  type="button"
                  onClick={() => setItemToDelete(editingProduct)}
                  className="px-3 py-2.5 min-h-[42px] text-rose-600 hover:bg-rose-50 rounded-xl transition-colors text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Eliminar este artículo"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Eliminar</span>
                </button>
              ) : (
                <div className="hidden sm:block" />
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-3.5 sm:px-4 py-2.5 min-h-[42px] text-slate-600 font-semibold hover:bg-slate-200/60 rounded-xl transition-colors text-xs sm:text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                {!editingProduct && (
                  <button
                    type="button"
                    disabled={isUploadingImage || isUploadingImage2}
                    onClick={() => saveFormProduct(true)}
                    className="px-3.5 sm:px-4 py-2.5 min-h-[42px] bg-white text-slate-800 border border-slate-300 font-semibold hover:bg-slate-100 rounded-xl transition-colors text-xs sm:text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    title="Guarda este artículo y abre automáticamente el siguiente código SKU corrido ascendente"
                  >
                    <Barcode className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="hidden sm:inline">Guardar y Crear Siguiente</span>
                    <span className="sm:hidden">Guardar +1</span>
                  </button>
                )}
                <button
                  type="submit"
                  form="product-modal-form"
                  disabled={isUploadingImage || isUploadingImage2}
                  className="px-4 sm:px-5 py-2.5 min-h-[42px] bg-emerald-600 text-white font-semibold hover:bg-emerald-700 rounded-xl shadow-xs transition-colors text-xs sm:text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  <span>
                    {isUploadingImage || isUploadingImage2
                      ? 'Subiendo...'
                      : editingProduct
                      ? 'Guardar Cambios'
                      : 'Guardar Artículo'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Modal: Establecer Descuento al Artículo */}
      {quickDiscountProduct && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <Percent className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 leading-tight">
                    Descuento del Artículo
                  </h3>
                  <p className="text-xs text-slate-500 truncate max-w-[240px]">
                    {quickDiscountProduct.name} ({quickDiscountProduct.code})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickDiscountProduct(null)}
                className="text-slate-400 hover:text-slate-600 w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickDiscount} className="p-5 space-y-4">
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="text-slate-500 font-medium">Precio de Venta Normal:</span>
                <span className="text-sm font-bold text-slate-900">
                  L. {Number(quickDiscountProduct.price || 0).toFixed(2)}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Establecer Descuento
                  </label>
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setQuickDiscountType('fixed')}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                        quickDiscountType === 'fixed'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Lempiras (L.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickDiscountType('percent')}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                        quickDiscountType === 'percent'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Porcentaje (%)
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                    {quickDiscountType === 'fixed' ? 'L.' : '%'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={
                      quickDiscountType === 'percent'
                        ? 100
                        : Number(quickDiscountProduct.price) || undefined
                    }
                    value={quickDiscountValue}
                    onChange={(e) => setQuickDiscountValue(e.target.value)}
                    placeholder="0.00"
                    autoFocus
                    className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none text-base font-bold text-slate-900"
                  />
                  {quickDiscountValue && (
                    <button
                      type="button"
                      onClick={() => setQuickDiscountValue('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Limpiar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-400 font-medium mr-1">Opciones rápidas:</span>
                  {[5, 10, 15, 20, 25, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setQuickDiscountType('percent');
                        setQuickDiscountValue(String(pct));
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        quickDiscountType === 'percent' && Number(quickDiscountValue) === pct
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setQuickDiscountValue('0')}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    Sin desc.
                  </button>
                </div>
              </div>

              {(() => {
                const baseP = Math.max(0, Number(quickDiscountProduct.price) || 0);
                const rawV = Math.max(0, parseFloat(quickDiscountValue) || 0);
                const discAmt =
                  quickDiscountType === 'percent'
                    ? Math.min(baseP, (baseP * Math.min(100, rawV)) / 100)
                    : Math.min(baseP, rawV);
                const finalP = Math.max(0, baseP - discAmt);

                return (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Descuento por unidad:</span>
                      <span className="font-bold text-rose-600">- L. {discAmt.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center pt-1.5 border-t border-emerald-200/70">
                      <span className="font-bold text-emerald-950 text-sm">
                        Precio Final con Descuento:
                      </span>
                      <span className="text-lg font-black text-emerald-700">
                        L. {finalP.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickDiscountProduct(null)}
                  className="px-4 py-2 text-slate-600 font-semibold hover:bg-slate-100 rounded-xl text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Guardar Descuento</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Product Deletion */}
      <ConfirmDialog
        isOpen={itemToDelete !== null}
        title="¿Eliminar este artículo?"
        message={
          itemToDelete
            ? `Se eliminará "${itemToDelete.name}" (${itemToDelete.code}) permanentemente de la base de datos de inventario.`
            : ''
        }
        confirmLabel="Sí, Eliminar Artículo"
        cancelLabel="Cancelar"
        isDestructive={true}
        onConfirm={() => {
          if (itemToDelete) {
            onDeleteProduct(itemToDelete.id);
            setItemToDelete(null);
            if (isModalOpen) handleCloseModal();
          }
        }}
        onCancel={() => setItemToDelete(null)}
      />

      {/* Bulk Stock & Catalog Excel Importer Modal (Option 1 + Option 2) */}
      <BulkStockImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        inventory={inventory}
        suppliers={suppliers}
        warehouses={warehousesData?.warehouses}
        onConfirmBulkImport={async (finalProducts, newSuppliers, summary) => {
          if (onBulkSaveProducts) {
            await onBulkSaveProducts(finalProducts, newSuppliers, summary);
          } else {
            for (const prod of finalProducts) {
              await onSaveProduct(prod);
            }
          }
        }}
        showToast={showToast}
      />

      {/* Multi-Printer & PDF Center Modal for Inventory Valuation Report */}
      <PrintFormatModal
        isOpen={showInventoryPrintModal}
        onClose={() => setShowInventoryPrintModal(false)}
        title="Reporte de Inventario y Valoración Financiera"
        subtitle={`${filteredInventory.length} productos filtrados (${inventoryFinancialSummary.totalUnits} unidades)`}
        storeSettings={storeSettings}
        defaultFormat="letter"
        buildHtml={(fmt) =>
          buildInventoryReportHtml(
            filteredInventory,
            storeSettings || { storeName: 'Tienda Gosén' },
            fmt,
            `Categoría: ${selectedCategory === 'all' ? 'Todas' : selectedCategory} | Proveedor: ${selectedSupplier === 'all' ? 'Todos' : selectedSupplier}`
          )
        }
        onDownloadPdf={() =>
          downloadInventoryReportPdf(
            filteredInventory,
            storeSettings || { storeName: 'Tienda Gosén' },
            `Categoría: ${selectedCategory === 'all' ? 'Todas' : selectedCategory} | Proveedor: ${selectedSupplier === 'all' ? 'Todos' : selectedSupplier}`
          )
        }
        showToast={showToast}
      />

      {/* Printable & PDF Product Catalog Builder Modal (Categories & Prices) */}
      <CatalogPdfBuilderModal
        isOpen={showCatalogPdfModal}
        onClose={() => setShowCatalogPdfModal(false)}
        inventory={inventory}
        storeSettings={storeSettings}
        initialCategory={selectedCategory}
        showToast={showToast}
      />
    </div>
  );
};
