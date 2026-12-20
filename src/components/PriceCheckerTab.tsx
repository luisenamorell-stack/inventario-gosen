import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Product,
  StoreWarehousesData,
  WarehouseLocation,
  PriceCheckerCreditHandoff,
  StoreSettings,
} from '../types';
import {
  getProductStockInWarehouse,
  getDefaultWarehousesForStore,
  findProductByCodeInCloud,
} from '../firebase/firestoreService';
import { playSound } from '../utils/audio';
import { AdaptiveImage } from './AdaptiveImage';
import { getProductColors, resolveColorSwatch } from '../utils/productColorUtils';
import {
  CreditQuoteSharePayload,
  downloadCreditQuoteImage,
  downloadCreditQuotePdf,
  generateCreditQuoteImageBlob,
  buildCreditQuoteWhatsAppText,
} from '../utils/printPdfService';
import {
  Barcode,
  Camera,
  CameraOff,
  Box,
  AlertCircle,
  Layers,
  Search,
  X,
  Package,
  Store,
  CheckCircle2,
  MapPin,
  CreditCard,
  Calculator,
  TrendingUp,
  Receipt,
  ArrowRight,
  Image as ImageIcon,
  FileText,
  MessageCircle,
  Loader2,
  Eye,
  EyeOff,
  Truck,
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';

interface PriceCheckerTabProps {
  inventory: Product[];
  warehousesData?: StoreWarehousesData;
  storeSettings?: StoreSettings;
  companyId?: string;
  hasWarehousesModule?: boolean;
  canUseCreditCalculator?: boolean;
  canViewCostPrice?: boolean;
  canSendToPos?: boolean;
  onProductFoundInCloud?: (product: Product) => void;
  onSendToPosCredit?: (handoff: PriceCheckerCreditHandoff) => void;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const normalizeText = (text: string) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const normalizeCodeCompact = (text: string) =>
  normalizeText(text).replace(/[\s\-_./]+/g, '');

const stripLeadingZeros = (text: string) => text.replace(/^0+(?=\d)/, '');

const CREDIT_MARKUP_STORAGE_KEY = 'price_checker_credit_markup_pct';

const loadDefaultCreditMarkupPct = (): number => {
  try {
    const raw = localStorage.getItem(CREDIT_MARKUP_STORAGE_KEY);
    const parsed = raw !== null ? parseFloat(raw) : NaN;
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 200) {
      return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return 20;
};

export const PriceCheckerTab: React.FC<PriceCheckerTabProps> = ({
  inventory,
  warehousesData,
  storeSettings,
  companyId,
  hasWarehousesModule = true,
  canUseCreditCalculator = false,
  canViewCostPrice = false,
  canSendToPos = false,
  onProductFoundInCloud,
  onSendToPosCredit,
  showToast,
}) => {
  const [inputCode, setInputCode] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchedCode, setSearchedCode] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCloudSearching, setIsCloudSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showCostPrice, setShowCostPrice] = useState(false);
  const cloudLookupSeqRef = useRef<number>(0);
  const [defaultCreditMarkupPct, setDefaultCreditMarkupPct] = useState<number>(() =>
    loadDefaultCreditMarkupPct()
  );
  const [creditTotalInput, setCreditTotalInput] = useState<string>('0');
  const [creditFrequency, setCreditFrequency] = useState<'weekly' | 'biweekly' | 'monthly'>(
    'biweekly'
  );
  const [creditInstallments, setCreditInstallments] = useState<number>(12);
  const [creditDownPct, setCreditDownPct] = useState<number | null>(20);
  const [creditDownPaymentInput, setCreditDownPaymentInput] = useState<string>('0');
  const [includeShipping, setIncludeShipping] = useState<boolean>(false);
  const [shippingCostInput, setShippingCostInput] = useState<string>('');
  const [shippingMarginInput, setShippingMarginInput] = useState<string>('');
  const [shippingApplyTo, setShippingApplyTo] = useState<'credit' | 'cash'>('credit');
  const [isExportingQuote, setIsExportingQuote] = useState<'image' | 'pdf' | 'whatsapp' | null>(
    null
  );
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const resultCardRef = useRef<HTMLDivElement | null>(null);
  const scannerBoxRef = useRef<HTMLDivElement | null>(null);
  const inventoryRef = useRef<Product[]>(inventory);

  useEffect(() => {
    inventoryRef.current = inventory;
  }, [inventory]);

  // Keep selectedProduct synced if inventory updates in real time
  useEffect(() => {
    if (!selectedProduct) return;
    const updated = inventory.find(
      (i) =>
        (selectedProduct.id && i.id === selectedProduct.id) ||
        normalizeText(i.code) === normalizeText(selectedProduct.code)
    );
    if (updated && updated !== selectedProduct) {
      setSelectedProduct(updated);
    }
  }, [inventory, selectedProduct]);

  // Reset quick credit calculator defaults whenever a different article is selected
  const selectedCreditSeedKey = selectedProduct
    ? `${selectedProduct.id || ''}-${selectedProduct.code || ''}`
    : '';
  useEffect(() => {
    if (!selectedProduct) return;
    const baseP = Number(selectedProduct.price) || 0;
    const disc = Math.min(baseP, Math.max(0, Number(selectedProduct.discount) || 0));
    const finalCash = Math.max(0, baseP - disc);
    const configuredCredit = Number(selectedProduct.creditPrice) || 0;

    // Credit price MUST be higher than cash price: use configured creditPrice if > finalCash,
    // otherwise automatically increase by defaultCreditMarkupPct (default +20%).
    const initialCreditTotal =
      configuredCredit > finalCash
        ? configuredCredit
        : Math.round(finalCash * (1 + defaultCreditMarkupPct / 100));

    const defaultDown = Math.round(initialCreditTotal * 0.2);
    setCreditTotalInput(String(initialCreditTotal));
    setCreditDownPct(20);
    setCreditDownPaymentInput(String(defaultDown));
    setCreditFrequency('biweekly');
    setCreditInstallments(12);
    setIncludeShipping(false);
    setShippingCostInput('');
    setShippingMarginInput('');
    setShippingApplyTo('credit');
    setShowCostPrice(false);
  }, [selectedCreditSeedKey]);

  // Active warehouses for this store (only shown when the company uses the Bodegas module)
  const activeWarehouses = useMemo<WarehouseLocation[]>(() => {
    const raw =
      Array.isArray(warehousesData?.warehouses) && warehousesData!.warehouses.length > 0
        ? warehousesData!.warehouses
        : getDefaultWarehousesForStore();
    const active = raw.filter((w) => w.isActive !== false);
    return active.length > 0 ? active : getDefaultWarehousesForStore();
  }, [warehousesData]);

  // Check if this store uses the multi-warehouse feature
  const usesWarehouses = useMemo(() => {
    if (hasWarehousesModule === false) return false;
    return activeWarehouses.length > 0;
  }, [hasWarehousesModule, activeWarehouses]);

  // Compute per-warehouse stock breakdown for the currently selected product
  const selectedProductWarehouseBreakdown = useMemo(() => {
    if (!selectedProduct || !usesWarehouses) return [];
    const list = activeWarehouses.map((wh) => {
      const stock = getProductStockInWarehouse(selectedProduct, wh.id, activeWarehouses);
      return {
        warehouse: wh,
        stock,
      };
    });
    // Sort so main sales floor or warehouses with available stock appear clearly
    return list.sort((a, b) => {
      if (a.stock > 0 && b.stock <= 0) return -1;
      if (b.stock > 0 && a.stock <= 0) return 1;
      if (a.warehouse.isMainSalesFloor && !b.warehouse.isMainSalesFloor) return -1;
      if (!a.warehouse.isMainSalesFloor && b.warehouse.isMainSalesFloor) return 1;
      return b.stock - a.stock;
    });
  }, [selectedProduct, usesWarehouses, activeWarehouses]);

  const availableWarehousesCount = useMemo(
    () => selectedProductWarehouseBreakdown.filter((entry) => entry.stock > 0).length,
    [selectedProductWarehouseBreakdown]
  );

  const scrollToResultCard = () => {
    setTimeout(() => {
      resultCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
  };

  // Live suggestions matching by SKU/code (strictly prioritized) or Product Name
  const matchingSuggestions = useMemo(() => {
    const query = normalizeText(inputCode);
    const qCompact = normalizeCodeCompact(inputCode);
    const qNoZero = stripLeadingZeros(qCompact);
    if (!query && !qCompact) return [];

    const queryTerms = query.split(/\s+/).filter(Boolean);

    const scored: Array<{ item: Product; score: number }> = [];
    for (const item of inventory) {
      const codeNorm = normalizeText(item.code || '');
      const codeCompact = normalizeCodeCompact(item.code || '');
      const codeNoZero = stripLeadingZeros(codeCompact);
      const docCodePart =
        item.id && item.id.includes('__')
          ? normalizeCodeCompact(item.id.split('__').slice(1).join('__'))
          : '';
      const nameNorm = normalizeText(item.name || '');
      const catNorm = normalizeText(item.category || '');
      const sizeNorm = normalizeText(item.size || '');
      const combinedNorm = `${codeNorm} ${codeCompact} ${nameNorm} ${sizeNorm} ${catNorm}`;

      let score = 0;

      if (codeNorm === query || (qCompact && (codeCompact === qCompact || docCodePart === qCompact))) {
        score = 1000;
      } else if (
        qNoZero &&
        qNoZero.length >= 2 &&
        (codeNoZero === qNoZero || codeCompact.endsWith(qNoZero))
      ) {
        score = 900;
      } else if (
        codeNorm.startsWith(query) ||
        (qCompact && (codeCompact.startsWith(qCompact) || docCodePart.startsWith(qCompact)))
      ) {
        score = 800;
      } else if (
        codeNorm.includes(query) ||
        (qCompact && (codeCompact.includes(qCompact) || docCodePart.includes(qCompact)))
      ) {
        score = 700;
      } else if (nameNorm === query) {
        score = 500;
      } else if (nameNorm.startsWith(query)) {
        score = 400;
      } else if (
        nameNorm.includes(query) ||
        catNorm.includes(query) ||
        combinedNorm.includes(query) ||
        (queryTerms.length > 1 && queryTerms.every((t) => combinedNorm.includes(t)))
      ) {
        score = 200;
      }

      if (score > 0) {
        scored.push({ item, score });
      }
    }

    return scored
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return String(a.item.name || '').localeCompare(String(b.item.name || ''), 'es', {
          sensitivity: 'base',
        });
      })
      .slice(0, 15)
      .map((entry) => entry.item);
  }, [inventory, inputCode]);

  // Automatic debounced live cloud lookup while typing a code on Android that hasn't arrived in local cache yet
  useEffect(() => {
    const raw = inputCode.trim();
    if (!showSuggestions || raw.length < 2 || matchingSuggestions.length > 0) {
      setIsCloudSearching(false);
      return;
    }

    const seq = ++cloudLookupSeqRef.current;
    const timer = setTimeout(async () => {
      setIsCloudSearching(true);
      try {
        const cloudMatch = await findProductByCodeInCloud(raw, companyId);
        if (seq !== cloudLookupSeqRef.current) return;
        if (cloudMatch && onProductFoundInCloud) {
          onProductFoundInCloud(cloudMatch);
        }
      } finally {
        if (seq === cloudLookupSeqRef.current) {
          setIsCloudSearching(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
    };
  }, [inputCode, showSuggestions, matchingSuggestions.length, companyId, onProductFoundInCloud]);

  // Close suggestions dropdown on outside tap/click (Android touch-friendly)
  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const handleSelectSuggestion = (product: Product) => {
    playSound('beep');
    setShowCostPrice(false);
    setSelectedProduct(product);
    setSearchedCode(product.code);
    setInputCode('');
    setShowSuggestions(false);
    if (isCameraActive) {
      stopScanner();
    }
    scrollToResultCard();
  };

  const handleSearch = async (queryToSearch: string, isVariantSwitch = false) => {
    const raw = queryToSearch.trim();
    const normQuery = normalizeText(raw);
    const compactQuery = normalizeCodeCompact(raw);
    const noZeroQuery = stripLeadingZeros(compactQuery);
    if (!normQuery && !compactQuery) return;
    setShowCostPrice(false);

    const currentInventory = inventoryRef.current;

    // 1. Exact SKU/Code (including space/hyphen/leading-zero tolerance) or Name-Size match first
    let found = currentInventory.find(
      (i) =>
        normalizeText(i.code) === normQuery ||
        (compactQuery && normalizeCodeCompact(i.code) === compactQuery) ||
        (noZeroQuery &&
          noZeroQuery.length >= 2 &&
          stripLeadingZeros(normalizeCodeCompact(i.code)) === noZeroQuery) ||
        (i.size && normalizeText(`${i.name}-${i.size}`) === normQuery) ||
        normalizeText(i.name) === normQuery
    );

    // 2. Partial SKU/Code match BEFORE partial Product Name match
    if (!found) {
      found = currentInventory.find(
        (i) =>
          normalizeText(i.code).includes(normQuery) ||
          (compactQuery && normalizeCodeCompact(i.code).includes(compactQuery))
      );
    }

    // 3. Fallback to partial Product Name match
    if (!found) {
      found = currentInventory.find(
        (i) =>
          normalizeText(i.name).includes(normQuery) ||
          normalizeText(`${i.name} ${i.size || ''}`).includes(normQuery)
      );
    }

    setSearchedCode(raw);
    setShowSuggestions(false);

    // 4. Instant live Firestore cloud lookup if code wasn't in local cache yet (e.g. newly created/edited on PC!)
    if (!found && !isVariantSwitch) {
      const seq = ++cloudLookupSeqRef.current;
      setIsCloudSearching(true);
      try {
        const cloudMatch = await findProductByCodeInCloud(raw, companyId);
        if (seq === cloudLookupSeqRef.current && cloudMatch) {
          found = cloudMatch;
          if (onProductFoundInCloud) {
            onProductFoundInCloud(cloudMatch);
          }
        }
      } finally {
        if (seq === cloudLookupSeqRef.current) {
          setIsCloudSearching(false);
        }
      }
    }

    if (found) {
      if (!isVariantSwitch) {
        playSound('beep');
      } else {
        playSound('click');
      }
      setSelectedProduct(found);
    } else {
      playSound('error');
      setSelectedProduct(null);
    }

    if (!isVariantSwitch) {
      scrollToResultCard();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputCode.trim()) {
      if (isCameraActive) {
        stopScanner();
      }
      void handleSearch(inputCode);
      setInputCode('');
    }
  };

  // Camera Scanner
  const startScanner = async () => {
    setShowCostPrice(false);
    setCameraError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const msg =
        'Este navegador o dispositivo no permite acceso a la cámara. Puedes usar un lector USB o escribir el código manualmente.';
      setCameraError(msg);
      showToast(msg, 'warning');
      inputRef.current?.focus();
      return;
    }

    try {
      if (scannerRef.current) {
        await stopScanner();
      }

      const html5QrCode = new Html5Qrcode('price-reader');
      scannerRef.current = html5QrCode;
      setIsCameraActive(true);

      setTimeout(() => {
        scannerBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);

      const config = {
        fps: 12,
        qrbox: { width: 250, height: 160 },
        aspectRatio: 1.0,
      };

      const onScanSuccess = async (decodedText: string) => {
        if (scannerRef.current && scannerRef.current.getState() === Html5QrcodeScannerState.SCANNING) {
          // Immediately stop and close the camera so the user sees the scanned product right away
          await stopScanner();
          handleSearch(decodedText);
        }
      };

      try {
        await html5QrCode.start({ facingMode: 'environment' }, config, onScanSuccess, () => {});
      } catch (primaryErr: unknown) {
        const primaryMsg = String(
          primaryErr instanceof Error ? primaryErr.message : primaryErr || ''
        ).toLowerCase();
        const isConstraintOrNotFound =
          primaryMsg.includes('overconstrained') ||
          primaryMsg.includes('notfound') ||
          primaryMsg.includes('requested device not found') ||
          primaryMsg.includes('could not start video source');

        if (!isConstraintOrNotFound) {
          throw primaryErr;
        }
        // Fallback to front/default webcam on laptops and desktops without a rear camera
        await html5QrCode.start({ facingMode: 'user' }, config, onScanSuccess, () => {});
      }
    } catch (err: unknown) {
      const errText = String(err instanceof Error ? err.message : err || '');
      const lower = errText.toLowerCase();
      const isPermissionDenied =
        lower.includes('notallowederror') ||
        lower.includes('permission denied') ||
        lower.includes('permission dismissed') ||
        lower.includes('not allowed');
      const isNotFound =
        lower.includes('notfounderror') ||
        lower.includes('requested device not found') ||
        lower.includes('no camera');

      const friendlyMessage = isPermissionDenied
        ? 'Permiso de cámara denegado. Habilita la cámara en el icono del candado de tu navegador o busca el código manualmente.'
        : isNotFound
        ? 'No se detectó ninguna cámara en este dispositivo. Puedes buscar escribiendo el código o con lector USB.'
        : 'No se pudo iniciar la cámara en este momento. Puedes escribir el código o nombre del artículo abajo.';

      console.warn('Price scanner unavailable:', errText);
      setCameraError(friendlyMessage);
      showToast(friendlyMessage, 'warning');
      setIsCameraActive(false);
      scannerRef.current = null;
      inputRef.current?.focus();
    }
  };

  const stopScanner = async () => {
    const activeScanner = scannerRef.current;
    scannerRef.current = null;
    setIsCameraActive(false);
    if (activeScanner) {
      try {
        const state = activeScanner.getState();
        if (state === Html5QrcodeScannerState.SCANNING || state === Html5QrcodeScannerState.PAUSED) {
          await activeScanner.stop();
        }
      } catch (err) {
        console.error('Error stopping scanner:', err);
      }
    }
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  // Compute related items for the model
  const relatedItems = selectedProduct
    ? inventory.filter(
        (i) => i.name.toLowerCase() === selectedProduct.name.toLowerCase()
      )
    : [];

  const selectedProductStock = selectedProduct
    ? Math.max(0, Math.round(Number(selectedProduct.stock) || 0))
    : 0;

  const totalGlobalStock = relatedItems.reduce(
    (sum, curr) => sum + (Number(curr.stock) || 0),
    0
  );

  const stockBadgeColor =
    selectedProductStock <= 0
      ? 'text-red-600 bg-red-100 border border-red-200'
      : selectedProductStock <= 3
      ? 'text-orange-700 bg-orange-100 border border-orange-200'
      : 'text-emerald-700 bg-emerald-100 border border-emerald-200';

  return (
    <div className="flex-1 min-h-0 h-full w-full p-3 sm:p-6 lg:p-8 bg-slate-100 overflow-y-auto scroll-container pb-36 md:pb-24">
      <header className="mb-4 text-center max-w-2xl mx-auto">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-800">Verificador de Precios</h1>
        <p className="text-slate-500 text-xs sm:text-sm mt-1">
          Escanea el código de barras o busca por <strong>SKU / código</strong> o <strong>nombre del artículo</strong> para ver su precio{usesWarehouses ? ' y disponibilidad por bodega' : ''} al instante.
        </p>
      </header>

      <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
        {/* Input & Scanner Card */}
        <div
          ref={scannerBoxRef}
          className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200 flex flex-col items-center relative"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-emerald-400 rounded-t-2xl"></div>

          {/* Camera Viewport */}
          <div
            className={`w-full max-w-sm rounded-xl overflow-hidden bg-slate-50 relative mb-4 border-2 border-dashed border-slate-200 ${
              isCameraActive ? 'block' : 'hidden'
            }`}
          >
            <div id="price-reader" className="w-full min-h-[180px]"></div>
            {isCameraActive && (
              <div className="absolute bottom-3 left-0 right-0 flex justify-center z-10">
                <button
                  onClick={stopScanner}
                  className="px-4 py-1.5 bg-rose-600 text-white rounded-full text-xs font-semibold hover:bg-rose-700 shadow-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Detener Cámara</span>
                </button>
              </div>
            )}
          </div>

          {/* Activate Camera Button */}
          {!isCameraActive && (
            <div className="text-center w-full mb-5 mt-2 space-y-2.5">
              <button
                onClick={startScanner}
                className="px-6 py-3 bg-slate-800 text-white rounded-xl font-medium hover:bg-slate-700 transition-colors shadow-sm flex items-center gap-2.5 mx-auto cursor-pointer text-sm"
              >
                <Camera className="w-4 h-4 text-emerald-400" />
                <span>Usar Cámara del Dispositivo</span>
              </button>
              {cameraError && (
                <div className="max-w-md mx-auto bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span className="flex-1 leading-relaxed">{cameraError}</span>
                  <button
                    type="button"
                    onClick={() => setCameraError(null)}
                    className="text-amber-500 hover:text-amber-700 cursor-pointer shrink-0"
                    aria-label="Cerrar aviso de cámara"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Manual Input Form (Supports SKU and Product Name with Live Suggestions) */}
          <div ref={searchContainerRef} className="w-full relative">
            <form onSubmit={handleSubmit} className="w-full relative flex items-center">
              <span className="absolute left-4 text-slate-400 pointer-events-none">
                <Search className="w-5 h-5" />
              </span>
              <input
                ref={inputRef}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={inputCode}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setInputCode(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Escribe el SKU, código o nombre del artículo..."
                className="w-full py-3.5 pl-12 pr-24 border-2 border-slate-200 rounded-xl focus:border-blue-500 outline-none text-sm sm:text-base text-slate-800 transition-colors bg-slate-50"
              />
              {inputCode && (
                <button
                  type="button"
                  onClick={() => {
                    setInputCode('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-20 p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                className="absolute right-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Buscar
              </button>
            </form>

            {/* Live Autocomplete Suggestions Dropdown */}
            {showSuggestions && inputCode.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-slate-200 rounded-xl shadow-xl z-30 max-h-80 overflow-y-auto divide-y divide-slate-100">
                {matchingSuggestions.length > 0 ? (
                  matchingSuggestions.map((item) => {
                    const stockNum = Number(item.stock) || 0;
                    const availableWhSummary = usesWarehouses
                      ? activeWarehouses
                          .map((wh) => ({
                            name: wh.name,
                            qty: getProductStockInWarehouse(item, wh.id, activeWarehouses),
                          }))
                          .filter((w) => w.qty > 0)
                      : [];

                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectSuggestion(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectSuggestion(item);
                          }
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-blue-50/70 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200 shrink-0 overflow-hidden">
                            <AdaptiveImage
                              src={item.img}
                              secondarySrc={item.img2}
                              alt={item.name}
                              variant="product"
                              compactGalleryControls
                              fallback={<Box className="w-5 h-5" />}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-800 truncate">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500 font-mono truncate">
                              SKU: {item.code}
                              {item.size ? ` · Talla ${item.size}` : ''}
                              {item.category ? ` · ${item.category}` : ''}
                            </p>
                            {usesWarehouses && availableWhSummary.length > 0 && (
                              <p className="text-[11px] text-emerald-700 font-semibold truncate mt-0.5">
                                {availableWhSummary
                                  .map((w) => `${w.name}: ${w.qty}`)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {Number(item.discount) > 0 ? (
                            <div className="flex flex-col items-end">
                              <span className="text-[10px] text-slate-400 line-through font-mono">
                                L&nbsp;{Number(item.price).toFixed(2)}
                              </span>
                              <span className="text-sm font-black text-emerald-700 tabular-nums whitespace-nowrap">
                                L&nbsp;{Math.max(0, Number(item.price) - Number(item.discount)).toFixed(2)}
                              </span>
                              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded">
                                -L&nbsp;{Number(item.discount).toFixed(2)}
                              </span>
                            </div>
                          ) : (
                            <p className="text-sm font-black text-blue-700 tabular-nums whitespace-nowrap">
                              L&nbsp;{Number(item.price).toFixed(2)}
                            </p>
                          )}
                          {canUseCreditCalculator &&
                            (() => {
                              const itemFinalCash = Math.max(
                                0,
                                Number(item.price) - Number(item.discount || 0)
                              );
                              const itemConfiguredCredit = Number(item.creditPrice) || 0;
                              if (itemFinalCash < 4000 && itemConfiguredCredit < 4000) return null;
                              const previewCredit =
                                itemConfiguredCredit > itemFinalCash
                                  ? itemConfiguredCredit
                                  : Math.round(
                                      itemFinalCash * (1 + defaultCreditMarkupPct / 100)
                                    );
                              return (
                                <p className="text-[10px] font-bold text-amber-700 tabular-nums whitespace-nowrap mt-0.5">
                                  Créd: L&nbsp;{previewCredit.toFixed(2)}
                                </p>
                              );
                            })()}
                          {canViewCostPrice && showCostPrice && (Number(item.cost) || 0) > 0 && (
                            <p className="text-[10px] font-bold text-slate-600 tabular-nums whitespace-nowrap mt-0.5">
                              Costo: L&nbsp;{Number(item.cost).toFixed(2)}
                            </p>
                          )}
                          <p
                            className={`text-[11px] font-semibold tabular-nums mt-0.5 ${
                              stockNum > 0 ? 'text-emerald-600' : 'text-rose-500'
                            }`}
                          >
                            {stockNum > 0 ? `${stockNum} disp.` : 'Agotado'}
                          </p>
                        </div>
                      </div>
                    );
                  })
                ) : isCloudSearching ? (
                  <div className="px-4 py-3 text-xs text-blue-600 font-medium flex items-center justify-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Buscando "{inputCode.trim()}" en la nube...</span>
                  </div>
                ) : (
                  <div className="px-4 py-3 text-xs text-slate-500 text-center">
                    No hay coincidencias para "{inputCode}"
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Search Result Display */}
        <div ref={resultCardRef} className="scroll-mt-3">
          {selectedProduct ? (
            <div className="bg-white p-5 sm:p-8 rounded-2xl shadow-xl border-2 border-emerald-500/30 text-center animate-in fade-in zoom-in-95 duration-200">
              {/* Quick Re-Scan Bar */}
              <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                  <Barcode className="w-3.5 h-3.5" />
                  Artículo Escaneado
                </span>
                <button
                  type="button"
                  onClick={startScanner}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Escanear Otro</span>
                </button>
              </div>

              {/* Image Preview (Smart Adaptive Container) */}
              <div className="flex justify-center mb-4">
                <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-300 border border-slate-200 shadow-sm overflow-hidden">
                  <AdaptiveImage
                    src={selectedProduct.img}
                    secondarySrc={selectedProduct.img2}
                    alt={selectedProduct.name}
                    variant="product"
                    enableZoom
                    fallback={<Box className="w-16 h-16" />}
                  />
                </div>
              </div>

              <p className="text-xs font-bold text-blue-500 uppercase tracking-widest mb-1">
                {selectedProduct.category}
              </p>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-800 mb-1 leading-tight">
                {selectedProduct.name}
              </h2>
              <p className="text-slate-400 font-mono text-xs mb-3">
                Cód: {selectedProduct.code}
                {selectedProduct.size ? ` · Talla: ${selectedProduct.size}` : ''}
              </p>
              {getProductColors(selectedProduct).length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 mb-5">
                  {getProductColors(selectedProduct).map((colName) => {
                    const sw = resolveColorSwatch(colName);
                    return (
                      <span
                        key={colName}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border"
                          style={{
                            background: sw.hex,
                            borderColor: sw.borderHex,
                          }}
                        />
                        <span>{colName}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Price Box + Credit & Quick Installment Calculator (>= L. 4,000.00) */}
              {(() => {
                const basePrice = Number(selectedProduct.price) || 0;
                const disc = Math.min(basePrice, Math.max(0, Number(selectedProduct.discount) || 0));
                const finalPrice = Math.max(0, basePrice - disc);
                const configuredCreditPrice = Math.max(0, Number(selectedProduct.creditPrice) || 0);
                const isCreditEligible = finalPrice >= 4000 || configuredCreditPrice >= 4000;

                const fallbackHigherCredit =
                  configuredCreditPrice > finalPrice
                    ? configuredCreditPrice
                    : Math.round(finalPrice * (1 + defaultCreditMarkupPct / 100));
                const parsedCreditInput = parseFloat(creditTotalInput);
                const effectiveCreditTotal =
                  !Number.isNaN(parsedCreditInput) && parsedCreditInput > 0
                    ? parsedCreditInput
                    : fallbackHigherCredit;

                const creditMarkupAmount = effectiveCreditTotal - finalPrice;
                const creditMarkupPercent =
                  finalPrice > 0 ? (creditMarkupAmount / finalPrice) * 100 : 0;

                const shippingCostVal = includeShipping
                  ? Math.max(0, parseFloat(shippingCostInput) || 0)
                  : 0;
                const shippingMarginVal = includeShipping
                  ? Math.max(0, parseFloat(shippingMarginInput) || 0)
                  : 0;
                const shippingChargeVal = includeShipping
                  ? Number((shippingCostVal + shippingMarginVal).toFixed(2))
                  : 0;
                const shippingAppliedToCredit =
                  includeShipping && shippingApplyTo === 'credit' ? shippingChargeVal : 0;
                const shippingAppliedToCash =
                  includeShipping && shippingApplyTo === 'cash' ? shippingChargeVal : 0;

                const grandCreditTotal = Number(
                  (effectiveCreditTotal + shippingAppliedToCredit).toFixed(2)
                );
                const cashTotalWithShipping = Number(
                  (finalPrice + shippingAppliedToCash).toFixed(2)
                );

                const unitCost = Math.max(0, Number(selectedProduct.cost) || 0);
                const totalCostWithShipping = unitCost + shippingCostVal;
                const totalCreditRevenue = Number(
                  (effectiveCreditTotal + shippingChargeVal).toFixed(2)
                );
                const creditProfit = totalCreditRevenue - totalCostWithShipping;
                const creditMarginPct =
                  totalCreditRevenue > 0 ? (creditProfit / totalCreditRevenue) * 100 : 0;
                const creditRoiOnCostPct =
                  totalCostWithShipping > 0 ? (creditProfit / totalCostWithShipping) * 100 : 0;

                const rawDown = Math.max(0, parseFloat(creditDownPaymentInput) || 0);
                const safeDownPayment = Math.min(grandCreditTotal, rawDown);
                const financedBalance = Math.max(0, grandCreditTotal - safeDownPayment);
                const safeInstallments = Math.max(1, Math.round(Number(creditInstallments) || 1));
                const quotaAmount = financedBalance / safeInstallments;

                const applyCreditMarkupPct = (pct: number) => {
                  const cleanPct = Math.max(1, Math.min(200, pct));
                  const nextCreditTotal = Math.round(finalPrice * (1 + cleanPct / 100));
                  setCreditTotalInput(String(nextCreditTotal));
                  setDefaultCreditMarkupPct(cleanPct);
                  try {
                    localStorage.setItem(CREDIT_MARKUP_STORAGE_KEY, String(cleanPct));
                  } catch {
                    // ignore storage write error
                  }
                  if (creditDownPct !== null) {
                    const nextGrand = nextCreditTotal + shippingAppliedToCredit;
                    setCreditDownPaymentInput(
                      String(Math.round((nextGrand * creditDownPct) / 100))
                    );
                  }
                };

                const handleCreditTotalDirectChange = (rawVal: string) => {
                  setCreditTotalInput(rawVal);
                  const numeric = parseFloat(rawVal);
                  if (!Number.isNaN(numeric) && numeric >= 0 && creditDownPct !== null) {
                    const nextGrand = numeric + shippingAppliedToCredit;
                    setCreditDownPaymentInput(
                      String(Math.round((nextGrand * creditDownPct) / 100))
                    );
                  }
                };

                const frequencyConfig = {
                  weekly: {
                    label: 'Semanal',
                    unitPlural: 'semanas',
                    unitSingular: 'semana',
                    presets: [8, 12, 16, 24, 36, 52],
                  },
                  biweekly: {
                    label: 'Quincenal',
                    unitPlural: 'quincenas',
                    unitSingular: 'quincena',
                    presets: [4, 6, 8, 12, 18, 24],
                  },
                  monthly: {
                    label: 'Mensual',
                    unitPlural: 'meses',
                    unitSingular: 'mes',
                    presets: [3, 6, 9, 12, 18, 24],
                  },
                }[creditFrequency];

                return (
                  <div className="space-y-4 mb-5">
                    <div
                      className={`rounded-2xl p-5 sm:p-6 border flex flex-col items-center justify-center shadow-inner ${
                        disc > 0
                          ? 'bg-emerald-50/90 border-emerald-200'
                          : 'bg-blue-50 border-blue-100'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold mb-1 uppercase tracking-wide ${
                          disc > 0 ? 'text-emerald-700' : 'text-blue-600'
                        }`}
                      >
                        {disc > 0 ? 'Precio Contado con Descuento' : 'Precio de Contado'}{' '}
                        {selectedProduct.size && (
                          <span
                            className={`px-2 py-0.5 rounded ml-1 font-bold ${
                              disc > 0
                                ? 'bg-emerald-200 text-emerald-900'
                                : 'bg-blue-200 text-blue-800'
                            }`}
                          >
                            Talla {selectedProduct.size}
                          </span>
                        )}
                      </p>

                      {disc > 0 && (
                        <div className="flex items-center justify-center gap-2 my-1 flex-wrap">
                          <span className="text-lg font-bold text-slate-400 line-through font-mono whitespace-nowrap">
                            Antes: L&nbsp;{basePrice.toFixed(2)}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-600 text-white shadow-xs whitespace-nowrap">
                            Descuento: -L&nbsp;{disc.toFixed(2)}
                            {selectedProduct.discountType === 'percent' && selectedProduct.discountValue
                              ? ` (${selectedProduct.discountValue}%)`
                              : ''}
                          </span>
                        </div>
                      )}

                      <p
                        className={`text-5xl sm:text-6xl font-black tracking-tight tabular-nums whitespace-nowrap ${
                          disc > 0 ? 'text-emerald-800' : 'text-blue-900'
                        }`}
                      >
                        L&nbsp;{finalPrice.toFixed(2)}
                      </p>

                      {includeShipping && shippingAppliedToCash > 0 && (
                        <div className="mt-2 px-3 py-1 rounded-xl bg-white/90 border border-blue-200 text-xs font-extrabold text-blue-900 tabular-nums flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>
                            Contado + Envío (L&nbsp;{shippingAppliedToCash.toFixed(2)}):{' '}
                            <strong className="text-blue-950">
                              L&nbsp;{cashTotalWithShipping.toFixed(2)}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>

                    {canViewCostPrice &&
                      (showCostPrice ? (
                        <div className="rounded-2xl p-4 sm:p-5 border border-slate-200 bg-slate-50/95 flex flex-col items-center justify-center shadow-inner relative">
                          <div className="w-full flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Eye className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                                Precio Costo
                              </p>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                                Uso Interno
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setShowCostPrice(false);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-700 text-[11px] font-bold transition-all cursor-pointer shrink-0"
                            >
                              <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span>Ocultar</span>
                            </button>
                          </div>

                          {unitCost > 0 ? (
                            <>
                              <p className="text-4xl sm:text-5xl font-black tracking-tight tabular-nums whitespace-nowrap text-slate-900">
                                L&nbsp;{unitCost.toFixed(2)}
                              </p>
                              {finalPrice > 0 && (
                                <p
                                  className={`text-xs font-bold tabular-nums mt-1.5 ${
                                    finalPrice - unitCost >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  Ganancia contado: {finalPrice - unitCost >= 0 ? '+' : '-'}L&nbsp;
                                  {Math.abs(finalPrice - unitCost).toFixed(2)} (
                                  {(((finalPrice - unitCost) / unitCost) * 100).toFixed(1)}% s/costo)
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xl sm:text-2xl font-bold text-slate-400">
                              Sin costo registrado
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setShowCostPrice(true);
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-[0.98] text-slate-600 hover:text-slate-900 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>Ver precio costo</span>
                          </button>
                        </div>
                      ))}

                    {canUseCreditCalculator && isCreditEligible ? (
                      <div className="rounded-2xl border border-slate-200 bg-white text-left overflow-hidden shadow-xs">
                        {/* Live Result Anchor: Cuota & Total always visible at a glance */}
                        <div className="bg-slate-900 text-white px-4 sm:px-5 py-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <span className="text-xs font-medium text-amber-300">
                                Cuota {frequencyConfig.label.toLowerCase()} ({safeInstallments} {frequencyConfig.unitPlural})
                              </span>
                              <p className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums whitespace-nowrap mt-0.5">
                                L&nbsp;{quotaAmount.toFixed(2)}
                              </p>
                            </div>

                            <div className="text-left sm:text-right">
                              <span className="text-xs font-medium text-slate-300">
                                {shippingAppliedToCredit > 0
                                  ? 'Total crédito (incl. envío)'
                                  : 'Total al crédito'}
                              </span>
                              <p className="text-xl sm:text-2xl font-extrabold text-white tabular-nums whitespace-nowrap mt-0.5">
                                L&nbsp;{grandCreditTotal.toFixed(2)}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 tabular-nums">
                            <span>
                              Prima:{' '}
                              <strong className="text-white font-semibold">
                                L&nbsp;{safeDownPayment.toFixed(2)}
                              </strong>
                            </span>
                            <span aria-hidden="true" className="text-slate-500">·</span>
                            <span>
                              Saldo a financiar:{' '}
                              <strong className="text-white font-semibold">
                                L&nbsp;{financedBalance.toFixed(2)}
                              </strong>
                            </span>
                            {includeShipping && shippingAppliedToCash > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-500">·</span>
                                <span className="text-emerald-300 font-semibold">
                                  Hoy al contado (prima + envío): L&nbsp;
                                  {(safeDownPayment + shippingAppliedToCash).toFixed(2)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {/* Step 1: Credit Price */}
                          <div className="p-4 sm:p-5 space-y-3">
                            <div className="flex items-baseline justify-between gap-2">
                              <h3 className="text-sm font-bold text-slate-900">
                                1. Precio al crédito
                              </h3>
                              <span className="text-xs text-slate-500 tabular-nums">
                                {creditMarkupAmount >= 0 ? '+' : '-'}L&nbsp;
                                {Math.abs(creditMarkupAmount).toFixed(2)} (
                                {creditMarkupPercent >= 0 ? '+' : ''}
                                {creditMarkupPercent.toFixed(0)}% vs contado)
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <div className="relative sm:w-44 shrink-0">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                  L.
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  enterKeyHint="done"
                                  min={finalPrice}
                                  step="any"
                                  value={creditTotalInput}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => handleCreditTotalDirectChange(e.target.value)}
                                  className="w-full min-h-[42px] pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold tabular-nums text-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400 outline-none"
                                />
                              </div>

                              <div className="grid grid-cols-5 gap-1.5 flex-1">
                                {[15, 20, 25, 30, 40].map((pct) => {
                                  const isCurrentPct =
                                    Math.abs(creditMarkupPercent - pct) < 0.35;
                                  return (
                                    <button
                                      key={pct}
                                      type="button"
                                      onClick={() => applyCreditMarkupPct(pct)}
                                      className={`min-h-[42px] px-2 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                                        isCurrentPct
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      +{pct}%
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Step 2: Payment Frequency, Down Payment & Installments */}
                          <div className="p-4 sm:p-5 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-slate-900">
                                2. Prima y cuotas
                              </h3>
                            </div>

                            {/* Segmented Frequency Selector */}
                            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                              {(
                                [
                                  { id: 'weekly', label: 'Semanal' },
                                  { id: 'biweekly', label: 'Quincenal' },
                                  { id: 'monthly', label: 'Mensual' },
                                ] as const
                              ).map((freq) => (
                                <button
                                  key={freq.id}
                                  type="button"
                                  onClick={() => {
                                    setCreditFrequency(freq.id);
                                    setCreditInstallments(
                                      freq.id === 'weekly' ? 16 : freq.id === 'biweekly' ? 12 : 6
                                    );
                                  }}
                                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                                    creditFrequency === freq.id
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {freq.label}
                                </button>
                              ))}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              {/* Prima Input + 4 Presets */}
                              <div className="space-y-2">
                                <label className="block text-xs font-semibold text-slate-600">
                                  Prima inicial (L.)
                                </label>
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                    L.
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    enterKeyHint="done"
                                    min="0"
                                    max={grandCreditTotal}
                                    step="any"
                                    value={creditDownPaymentInput}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => {
                                      setCreditDownPct(null);
                                      setCreditDownPaymentInput(e.target.value);
                                    }}
                                    className="w-full min-h-[42px] pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold tabular-nums text-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400 outline-none"
                                  />
                                </div>
                                <div className="grid grid-cols-4 gap-1.5">
                                  {[0, 10, 20, 30].map((pct) => {
                                    const presetVal = Math.round((grandCreditTotal * pct) / 100);
                                    const isSelected =
                                      creditDownPct === pct ||
                                      Math.round(safeDownPayment) === presetVal;
                                    return (
                                      <button
                                        key={pct}
                                        type="button"
                                        onClick={() => {
                                          setCreditDownPct(pct);
                                          setCreditDownPaymentInput(String(presetVal));
                                        }}
                                        className={`min-h-[34px] px-1.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                                          isSelected
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                        }`}
                                      >
                                        {pct === 0 ? 'Sin prima' : `${pct}%`}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Installments Stepper + 4 Presets */}
                              <div className="space-y-2">
                                <label className="block text-xs font-semibold text-slate-600">
                                  Número de cuotas ({frequencyConfig.unitPlural})
                                </label>
                                <div className="flex items-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCreditInstallments((prev) => Math.max(1, prev - 1))
                                    }
                                    className="min-h-[42px] px-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 border-r-0 rounded-l-xl font-bold text-slate-700 text-base cursor-pointer"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    enterKeyHint="done"
                                    min="1"
                                    max="120"
                                    value={creditInstallments}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value, 10);
                                      setCreditInstallments(
                                        Number.isNaN(val) ? 1 : Math.min(120, Math.max(1, val))
                                      );
                                    }}
                                    className="w-full min-h-[42px] py-2 border border-slate-200 bg-slate-50 focus:bg-white text-center text-sm font-bold tabular-nums text-slate-900 outline-none focus:ring-2 focus:ring-slate-900/15 min-w-0"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCreditInstallments((prev) => Math.min(120, prev + 1))
                                    }
                                    className="min-h-[42px] px-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 border-l-0 rounded-r-xl font-bold text-slate-700 text-base cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                                <div className="grid grid-cols-4 gap-1.5">
                                  {frequencyConfig.presets.slice(0, 4).map((count) => (
                                    <button
                                      key={count}
                                      type="button"
                                      onClick={() => setCreditInstallments(count)}
                                      className={`min-h-[34px] px-1.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                                        safeInstallments === count
                                          ? 'bg-amber-600 text-white border-amber-600'
                                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      {count}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Step 3: Optional Shipping / Freight & Fuel */}
                          <div className="p-4 sm:p-5 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={includeShipping}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setIncludeShipping(checked);
                                    if (!checked) {
                                      setShippingCostInput('');
                                      setShippingMarginInput('');
                                    }
                                  }}
                                  className="w-4 h-4 rounded text-slate-900 focus:ring-slate-500 cursor-pointer"
                                />
                                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                  <Truck className="w-4 h-4 text-slate-500 shrink-0" />
                                  <span>3. Agregar envío / flete</span>
                                </span>
                              </label>

                              {includeShipping && shippingChargeVal > 0 && (
                                <span className="text-xs font-bold text-slate-700 tabular-nums whitespace-nowrap">
                                  +L&nbsp;{shippingChargeVal.toFixed(2)}
                                </span>
                              )}
                            </div>

                            {includeShipping && (
                              <div className="space-y-3 pt-1">
                                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                                  <button
                                    type="button"
                                    onClick={() => setShippingApplyTo('credit')}
                                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                                      shippingApplyTo === 'credit'
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Sumar al Crédito
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShippingApplyTo('cash')}
                                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                                      shippingApplyTo === 'cash'
                                        ? 'bg-white text-emerald-800 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Cobrar al Contado
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                  <div className="space-y-1">
                                    <label className="block text-xs font-semibold text-slate-600">
                                      Costo flete / comb.
                                    </label>
                                    <div className="relative">
                                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                        L.
                                      </span>
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        enterKeyHint="done"
                                        min="0"
                                        step="any"
                                        placeholder="0.00"
                                        value={shippingCostInput}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) => setShippingCostInput(e.target.value)}
                                        className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold tabular-nums text-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/15 outline-none"
                                      />
                                    </div>
                                  </div>

                                  <div className="space-y-1">
                                    <label className="block text-xs font-semibold text-slate-600">
                                      Ganancia envío
                                    </label>
                                    <div className="relative">
                                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                        L.
                                      </span>
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        enterKeyHint="done"
                                        min="0"
                                        step="any"
                                        placeholder="0.00"
                                        value={shippingMarginInput}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) => setShippingMarginInput(e.target.value)}
                                        className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold tabular-nums text-emerald-700 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none"
                                      />
                                    </div>
                                  </div>

                                  <div className="space-y-1">
                                    <label className="block text-xs font-semibold text-slate-900">
                                      Total envío cliente
                                    </label>
                                    <div className="relative">
                                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                        L.
                                      </span>
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        enterKeyHint="done"
                                        min="0"
                                        step="any"
                                        placeholder="0.00"
                                        value={shippingChargeVal > 0 ? String(shippingChargeVal) : ''}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) => {
                                          const raw = e.target.value;
                                          if (raw === '') {
                                            setShippingCostInput('');
                                            setShippingMarginInput('');
                                            return;
                                          }
                                          const targetCharge = Math.max(0, parseFloat(raw) || 0);
                                          const currCost = Math.max(
                                            0,
                                            parseFloat(shippingCostInput) || 0
                                          );
                                          if (targetCharge >= currCost) {
                                            const nextMargin = Number(
                                              (targetCharge - currCost).toFixed(2)
                                            );
                                            setShippingMarginInput(
                                              nextMargin > 0 ? String(nextMargin) : ''
                                            );
                                          } else {
                                            setShippingCostInput(
                                              String(Number(targetCharge.toFixed(2)))
                                            );
                                            setShippingMarginInput('');
                                          }
                                        }}
                                        className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-white border border-slate-400 rounded-xl text-sm font-black tabular-nums text-slate-900 focus:ring-2 focus:ring-slate-900/15 outline-none"
                                      />
                                    </div>
                                  </div>
                                </div>

                                <p className="text-xs text-slate-500">
                                  {shippingApplyTo === 'credit'
                                    ? `El envío de L. ${shippingChargeVal.toFixed(2)} se suma al total financiado en cuotas.`
                                    : `El envío de L. ${shippingChargeVal.toFixed(2)} se cobra al contado (no entra en las cuotas).`}
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Quiet Internal Profit Bar (Hidden by default until user taps to reveal cost) */}
                          {canViewCostPrice &&
                            (showCostPrice ? (
                              <div className="px-4 sm:px-5 py-3 bg-slate-50/80 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs tabular-nums">
                                <span className="text-slate-500">
                                  {shippingCostVal > 0 ? 'Costo (art. + envío): ' : 'Costo: '}
                                  <strong className="text-slate-800 font-semibold">
                                    {totalCostWithShipping > 0
                                      ? `L\u00A0${totalCostWithShipping.toFixed(2)}`
                                      : 'Sin costo'}
                                  </strong>
                                </span>
                                <div className="flex items-center gap-3 flex-wrap">
                                  <span className="text-slate-500">
                                    Ganancia:{' '}
                                    <strong
                                      className={`font-bold ${
                                        creditProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                      }`}
                                    >
                                      {creditProfit >= 0 ? '+' : '-'}L&nbsp;
                                      {Math.abs(creditProfit).toFixed(2)}
                                    </strong>
                                    {totalCostWithShipping > 0 && (
                                      <span className="text-slate-500">
                                        {' '}
                                        ({creditRoiOnCostPct.toFixed(0)}% s/costo)
                                      </span>
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playSound('click');
                                      setShowCostPrice(false);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                                  >
                                    <EyeOff className="w-3 h-3 shrink-0" />
                                    <span>Ocultar</span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 flex items-center justify-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    playSound('click');
                                    setShowCostPrice(true);
                                  }}
                                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span>Ver costo y ganancia interna</span>
                                </button>
                              </div>
                            ))}

                          {/* Clean Actions Footer */}
                          <div className="p-4 sm:p-5 space-y-2.5 bg-white">
                            {canSendToPos && onSendToPosCredit && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (grandCreditTotal <= 0) {
                                    showToast(
                                      'Ingresa un precio total al crédito válido antes de pasar a POS.',
                                      'warning'
                                    );
                                    return;
                                  }
                                  playSound('click');
                                  onSendToPosCredit({
                                    id: `pc_credit_${Date.now()}`,
                                    product: selectedProduct,
                                    creditTotal: Number(effectiveCreditTotal.toFixed(2)),
                                    downPayment: Number(safeDownPayment.toFixed(2)),
                                    frequency: creditFrequency,
                                    installments: safeInstallments,
                                    installmentAmount: Number(quotaAmount.toFixed(2)),
                                    shippingEnabled: includeShipping && shippingChargeVal > 0,
                                    shippingCost: Number(shippingCostVal.toFixed(2)),
                                    shippingProfit: Number(shippingMarginVal.toFixed(2)),
                                    shippingCharge: Number(shippingChargeVal.toFixed(2)),
                                    shippingApplyTo,
                                  });
                                }}
                                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-sm font-bold transition-all cursor-pointer whitespace-nowrap"
                              >
                                <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span>Facturar al Crédito en POS</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                              </button>
                            )}

                            <div className="grid grid-cols-3 gap-2">
                              <button
                                type="button"
                                disabled={isExportingQuote !== null}
                                onClick={async () => {
                                  if (grandCreditTotal <= 0) {
                                    showToast(
                                      'Ingresa un precio total al crédito válido antes de enviar por WhatsApp.',
                                      'warning'
                                    );
                                    return;
                                  }
                                  const payload: CreditQuoteSharePayload = {
                                    product: selectedProduct,
                                    storeSettings,
                                    creditTotal: Number(grandCreditTotal.toFixed(2)),
                                    downPayment: Number(safeDownPayment.toFixed(2)),
                                    financedBalance: Number(financedBalance.toFixed(2)),
                                    frequency: creditFrequency,
                                    installments: safeInstallments,
                                    installmentAmount: Number(quotaAmount.toFixed(2)),
                                    ...(includeShipping && shippingChargeVal > 0
                                      ? {
                                          shippingCharge: Number(shippingChargeVal.toFixed(2)),
                                          shippingApplyTo,
                                        }
                                      : {}),
                                  };
                                  const whatsappText = buildCreditQuoteWhatsAppText(payload);
                                  setIsExportingQuote('whatsapp');
                                  try {
                                    playSound('click');
                                    const { blob, filename } =
                                      await generateCreditQuoteImageBlob(payload);

                                    let sharedNatively = false;
                                    if (
                                      typeof navigator !== 'undefined' &&
                                      typeof navigator.share === 'function' &&
                                      typeof File !== 'undefined'
                                    ) {
                                      const quoteFile = new File([blob], filename, {
                                        type: 'image/png',
                                      });
                                      if (
                                        !navigator.canShare ||
                                        navigator.canShare({ files: [quoteFile] })
                                      ) {
                                        try {
                                          await navigator.share({
                                            files: [quoteFile],
                                            title: `Cotización al Crédito - ${selectedProduct.name}`,
                                            text: whatsappText,
                                          });
                                          sharedNatively = true;
                                        } catch (shareErr: unknown) {
                                          if (
                                            shareErr instanceof Error &&
                                            shareErr.name === 'AbortError'
                                          ) {
                                            return;
                                          }
                                        }
                                      }
                                    }

                                    if (!sharedNatively) {
                                      const imgUrl = URL.createObjectURL(blob);
                                      const link = document.createElement('a');
                                      link.href = imgUrl;
                                      link.download = filename;
                                      document.body.appendChild(link);
                                      link.click();
                                      document.body.removeChild(link);
                                      window.setTimeout(() => URL.revokeObjectURL(imgUrl), 2000);

                                      const waLink = document.createElement('a');
                                      waLink.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(
                                        whatsappText
                                      )}`;
                                      waLink.target = '_blank';
                                      waLink.rel = 'noopener noreferrer';
                                      document.body.appendChild(waLink);
                                      waLink.click();
                                      document.body.removeChild(waLink);

                                      showToast(
                                        'Se descargó la imagen de la cotización y se abrió WhatsApp. Adjunta la imagen en el chat.',
                                        'success'
                                      );
                                    }
                                  } catch {
                                    const waFallback = document.createElement('a');
                                    waFallback.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(
                                      whatsappText
                                    )}`;
                                    waFallback.target = '_blank';
                                    waFallback.rel = 'noopener noreferrer';
                                    document.body.appendChild(waFallback);
                                    waFallback.click();
                                    document.body.removeChild(waFallback);
                                    showToast(
                                      'Se abrió WhatsApp con el plan de crédito listo para enviar.',
                                      'info'
                                    );
                                  } finally {
                                    setIsExportingQuote(null);
                                  }
                                }}
                                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 active:scale-[0.99] text-white text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                              >
                                {isExportingQuote === 'whatsapp' ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <MessageCircle className="w-4 h-4 shrink-0" />
                                )}
                                <span>WhatsApp</span>
                              </button>

                              <button
                                type="button"
                                disabled={isExportingQuote !== null}
                                onClick={async () => {
                                  if (grandCreditTotal <= 0) {
                                    showToast(
                                      'Ingresa un precio total al crédito válido antes de generar la imagen.',
                                      'warning'
                                    );
                                    return;
                                  }
                                  const payload: CreditQuoteSharePayload = {
                                    product: selectedProduct,
                                    storeSettings,
                                    creditTotal: Number(grandCreditTotal.toFixed(2)),
                                    downPayment: Number(safeDownPayment.toFixed(2)),
                                    financedBalance: Number(financedBalance.toFixed(2)),
                                    frequency: creditFrequency,
                                    installments: safeInstallments,
                                    installmentAmount: Number(quotaAmount.toFixed(2)),
                                    ...(includeShipping && shippingChargeVal > 0
                                      ? {
                                          shippingCharge: Number(shippingChargeVal.toFixed(2)),
                                          shippingApplyTo,
                                        }
                                      : {}),
                                  };
                                  setIsExportingQuote('image');
                                  try {
                                    playSound('click');
                                    await downloadCreditQuoteImage(payload);
                                    showToast(
                                      'Imagen de cotización con foto del artículo descargada.',
                                      'success'
                                    );
                                  } catch {
                                    showToast(
                                      'No se pudo generar la imagen de cotización.',
                                      'error'
                                    );
                                  } finally {
                                    setIsExportingQuote(null);
                                  }
                                }}
                                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 active:scale-[0.99] text-slate-800 text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                              >
                                {isExportingQuote === 'image' ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <ImageIcon className="w-4 h-4 shrink-0 text-slate-600" />
                                )}
                                <span>Imagen</span>
                              </button>

                              <button
                                type="button"
                                disabled={isExportingQuote !== null}
                                onClick={async () => {
                                  if (grandCreditTotal <= 0) {
                                    showToast(
                                      'Ingresa un precio total al crédito válido antes de generar el PDF.',
                                      'warning'
                                    );
                                    return;
                                  }
                                  const payload: CreditQuoteSharePayload = {
                                    product: selectedProduct,
                                    storeSettings,
                                    creditTotal: Number(grandCreditTotal.toFixed(2)),
                                    downPayment: Number(safeDownPayment.toFixed(2)),
                                    financedBalance: Number(financedBalance.toFixed(2)),
                                    frequency: creditFrequency,
                                    installments: safeInstallments,
                                    installmentAmount: Number(quotaAmount.toFixed(2)),
                                    ...(includeShipping && shippingChargeVal > 0
                                      ? {
                                          shippingCharge: Number(shippingChargeVal.toFixed(2)),
                                          shippingApplyTo,
                                        }
                                      : {}),
                                  };
                                  setIsExportingQuote('pdf');
                                  try {
                                    playSound('click');
                                    await downloadCreditQuotePdf(payload);
                                    showToast(
                                      'Cotización en PDF generada y descargada con éxito.',
                                      'success'
                                    );
                                  } catch {
                                    showToast(
                                      'No se pudo generar la cotización en PDF.',
                                      'error'
                                    );
                                  } finally {
                                    setIsExportingQuote(null);
                                  }
                                }}
                                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 active:scale-[0.99] text-slate-800 text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                              >
                                {isExportingQuote === 'pdf' ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <FileText className="w-4 h-4 shrink-0 text-slate-600" />
                                )}
                                <span>PDF</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : canUseCreditCalculator ? (
                      <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center justify-center gap-2">
                        <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Plan de crédito disponible únicamente en artículos desde{' '}
                          <strong className="text-slate-700 whitespace-nowrap">
                            L.&nbsp;4,000.00
                          </strong>{' '}
                          en adelante.
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              {/* Stock Summary Badge */}
              <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
                <div
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl ${stockBadgeColor} font-bold text-sm sm:text-base`}
                >
                  <Layers className="w-5 h-5 shrink-0" />
                  <span>
                    Stock Disponible: <strong className="tabular-nums">{selectedProductStock}</strong>{' '}
                    {selectedProductStock === 1 ? 'unidad' : 'unidades'}
                  </span>
                </div>
                {relatedItems.length > 1 && totalGlobalStock !== selectedProductStock && (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm">
                    <span>Total todas las tallas: {totalGlobalStock}</span>
                  </div>
                )}
              </div>

              {/* Warehouse Availability Breakdown (Shown when store uses the Bodegas module) */}
              {usesWarehouses && selectedProductWarehouseBreakdown.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-200/80 text-left">
                  <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-800 uppercase tracking-wide">
                          Disponibilidad por Bodega
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          {availableWarehousesCount > 0
                            ? `Disponible en ${availableWarehousesCount} de ${selectedProductWarehouseBreakdown.length} ${
                                selectedProductWarehouseBreakdown.length === 1 ? 'bodega' : 'bodegas'
                              }`
                            : 'Sin existencias disponibles en ninguna bodega'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedProductWarehouseBreakdown.map(({ warehouse, stock }) => {
                      const hasStock = stock > 0;
                      return (
                        <div
                          key={warehouse.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                            hasStock
                              ? 'bg-emerald-50/70 border-emerald-200/90 shadow-2xs'
                              : 'bg-slate-50 border-slate-200/80 opacity-75'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                hasStock
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              {warehouse.isMainSalesFloor ? (
                                <Store className="w-4 h-4" />
                              ) : (
                                <Package className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p
                                  className={`text-xs sm:text-sm font-extrabold truncate ${
                                    hasStock ? 'text-slate-900' : 'text-slate-600'
                                  }`}
                                >
                                  {warehouse.name}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                                <span className="font-mono font-semibold">
                                  {warehouse.code || (warehouse.isMainSalesFloor ? 'PRINCIPAL' : 'BODEGA')}
                                </span>
                                <span>·</span>
                                <span>
                                  {warehouse.isMainSalesFloor ? 'Sala de Ventas' : 'Almacén / Bodega'}
                                </span>
                              </p>
                              {warehouse.address && (
                                <p className="text-[10px] text-slate-400 truncate flex items-center gap-1 mt-0.5">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{warehouse.address}</span>
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`inline-flex flex-col items-end px-2.5 py-1 rounded-lg border ${
                                hasStock
                                  ? 'bg-white border-emerald-200 text-emerald-800'
                                  : 'bg-slate-100 border-slate-200 text-slate-500'
                              }`}
                            >
                              <span className="text-base sm:text-lg font-black tabular-nums leading-none">
                                {stock}
                              </span>
                              <span
                                className={`text-[9px] font-extrabold uppercase tracking-wider mt-0.5 flex items-center gap-0.5 ${
                                  hasStock ? 'text-emerald-600' : 'text-rose-500'
                                }`}
                              >
                                {hasStock ? (
                                  <>
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    <span>Disp.</span>
                                  </>
                                ) : (
                                  <span>Agotado</span>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size Variants Switcher */}
              {relatedItems.length > 1 && (
                <div className="mt-5 pt-5 border-t border-slate-100 w-full flex flex-col items-center">
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mb-3">
                    Toca otra talla para ver su precio y stock por bodega
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {relatedItems.map((variant) => {
                      const isSelected = variant.code === selectedProduct.code;
                      const stockNum = Number(variant.stock) || 0;

                      let btnStyle = 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700';
                      if (isSelected) {
                        btnStyle = 'ring-2 ring-blue-500 bg-blue-50 border-blue-200 text-blue-700 scale-105';
                      } else if (stockNum <= 0) {
                        btnStyle = 'bg-red-50 text-red-500 border-red-100 opacity-70';
                      }

                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => handleSearch(variant.code, true)}
                          className={`px-4 py-2 font-bold text-sm rounded-xl border shadow-sm flex flex-col items-center transition-all cursor-pointer ${btnStyle}`}
                        >
                          <span>{variant.size || variant.code}</span>
                          <span
                            className={`text-[10px] font-normal uppercase ${
                              isSelected
                                ? 'text-blue-500'
                                : stockNum > 0
                                ? 'text-slate-500'
                                : 'text-red-500'
                            }`}
                          >
                            {stockNum} unids
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : searchedCode ? (
            <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-100 text-center animate-in fade-in zoom-in-95 duration-200">
              <div className="w-20 h-20 rounded-full bg-rose-100 text-rose-500 flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-10 h-10" />
              </div>
              <h2 className="text-2xl font-bold text-slate-800 mb-2">Producto no encontrado</h2>
              <p className="text-slate-500 text-sm mb-5">
                El SKU o nombre{' '}
                <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded">
                  {searchedCode}
                </span>{' '}
                no está registrado en el inventario.
              </p>
              <button
                type="button"
                onClick={startScanner}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-emerald-400" />
                <span>Intentar Escanear de Nuevo</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
