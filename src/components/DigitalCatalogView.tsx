import React, { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  StoreSettings,
  Product,
  StoreBranchLocation,
  StoreBankAccount,
  UserSession,
  getOfficialAppBaseUrl,
} from '../types';
import {
  Share2,
  Copy,
  ExternalLink,
  QrCode,
  Download,
  Smartphone,
  Check,
  Save,
  Sparkles,
  Eye,
  Store,
  MessageSquare,
  Phone,
  Layers,
  ShoppingBag,
  Truck,
  Landmark,
  BookOpen,
  Tag,
  Search,
  X,
} from 'lucide-react';
import { WhatsAppIcon } from './SalesView';
import { CatalogPdfBuilderModal } from './CatalogPdfBuilderModal';
import { StoreLocationsEditor } from './StoreLocationsEditor';
import { StoreBankAccountsEditor, mergeBankAccountsWithPendingDraft } from './StoreBankAccountsEditor';
import {
  CATALOG_THEME_PRESETS,
  buildPaletteFromBrandColors,
  extractPaletteFromLogoSource,
} from '../utils/catalogThemeEngine';
import { normalizeCompanySlug } from '../firebase/firestoreService';

interface DigitalCatalogViewProps {
  storeSettings: StoreSettings;
  inventory: Product[];
  userSession?: UserSession | null;
  activeCompanyId?: string;
  customDomain?: string;
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
  onOpenPreview: (options?: { category?: string; onlyInStock?: boolean }) => void;
  showToast?: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const DigitalCatalogView: React.FC<DigitalCatalogViewProps> = ({
  storeSettings,
  inventory,
  userSession,
  activeCompanyId,
  customDomain,
  onSaveSettings,
  onOpenPreview,
  showToast,
}) => {
  const isAdminUser = !userSession || userSession.role === 'admin';
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showCatalogPdfModal, setShowCatalogPdfModal] = useState(false);
  const [selectedShareCategory, setSelectedShareCategory] = useState<string>('all');
  const [onlyInStockLink, setOnlyInStockLink] = useState<boolean>(false);
  const [categoryFilterSearch, setCategoryFilterSearch] = useState<string>('');

  // Editable Catalog Settings
  const [whatsappPhone, setWhatsappPhone] = useState(
    storeSettings.whatsappOrderPhone || storeSettings.phone || ''
  );
  const [welcomeMsg, setWelcomeMsg] = useState(
    storeSettings.catalogWelcomeMsg ||
      '¡Bienvenido a nuestro catálogo digital! Selecciona tus productos disponibles y haz tu pedido directamente por WhatsApp.'
  );
  const [showLocationsInCatalog, setShowLocationsInCatalog] = useState<boolean>(
    storeSettings.showLocationsInCatalog !== false
  );
  const [storeLocations, setStoreLocations] = useState<StoreBranchLocation[]>(
    Array.isArray(storeSettings.storeLocations) ? storeSettings.storeLocations : []
  );
  const [bankAccounts, setBankAccounts] = useState<StoreBankAccount[]>(
    Array.isArray(storeSettings.bankAccounts) ? storeSettings.bankAccounts : []
  );
  const [pendingBankDraft, setPendingBankDraft] = useState<StoreBankAccount | null>(null);
  const [catalogAccentColor, setCatalogAccentColor] = useState<string>(
    storeSettings.catalogAccentColor || ''
  );
  const [catalogHeaderBg, setCatalogHeaderBg] = useState<string>(
    storeSettings.catalogHeaderBg || ''
  );

  useEffect(() => {
    setWhatsappPhone(storeSettings.whatsappOrderPhone || storeSettings.phone || '');
    setWelcomeMsg(
      storeSettings.catalogWelcomeMsg ||
        '¡Bienvenido a nuestro catálogo digital! Selecciona tus productos disponibles y haz tu pedido directamente por WhatsApp.'
    );
    setShowLocationsInCatalog(storeSettings.showLocationsInCatalog !== false);
    setStoreLocations(Array.isArray(storeSettings.storeLocations) ? storeSettings.storeLocations : []);
    setBankAccounts(Array.isArray(storeSettings.bankAccounts) ? storeSettings.bankAccounts : []);
    setCatalogAccentColor(storeSettings.catalogAccentColor || '');
    setCatalogHeaderBg(storeSettings.catalogHeaderBg || '');
  }, [storeSettings]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Unique product categories with total & in-stock counts for single-category sharing
  const categoryStats = useMemo(() => {
    const map = new Map<string, { name: string; total: number; inStock: number }>();
    for (const p of inventory) {
      const cat = String(p.category || '').trim();
      if (!cat) continue;
      const key = cat.toLowerCase();
      const existing = map.get(key);
      const hasStock = (Number(p.stock) || 0) > 0 ? 1 : 0;
      if (existing) {
        existing.total += 1;
        existing.inStock += hasStock;
      } else {
        map.set(key, { name: cat, total: 1, inStock: hasStock });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
    );
  }, [inventory]);

  const filteredCategoryChips = useMemo(() => {
    const q = categoryFilterSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return categoryStats;
    return categoryStats.filter((c) =>
      c.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(q)
    );
  }, [categoryStats, categoryFilterSearch]);

  const selectedCategoryInfo = useMemo(() => {
    if (selectedShareCategory === 'all') return null;
    return (
      categoryStats.find(
        (c) => c.name.toLowerCase() === selectedShareCategory.toLowerCase()
      ) || null
    );
  }, [categoryStats, selectedShareCategory]);

  // Reset selected category if store switched and category no longer exists
  useEffect(() => {
    if (
      selectedShareCategory !== 'all' &&
      categoryStats.length > 0 &&
      !categoryStats.some((c) => c.name.toLowerCase() === selectedShareCategory.toLowerCase())
    ) {
      setSelectedShareCategory('all');
    }
  }, [categoryStats, selectedShareCategory]);

  // Generate public catalog link based on official domain (https://miapphn.online), tenant slug & optional category
  const baseUrl = getOfficialAppBaseUrl(customDomain);
  const activeCompanySlug = normalizeCompanySlug(
    activeCompanyId || storeSettings.companyId || 'gosen'
  );
  const isCategoryScoped = selectedShareCategory !== 'all' && Boolean(selectedShareCategory.trim());
  const shareableUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('empresa', activeCompanySlug);
    params.set('catalogo', '1');
    if (isCategoryScoped) {
      params.set('categoria', selectedShareCategory.trim());
    }
    if (onlyInStockLink) {
      params.set('disponible', '1');
    }
    return `${baseUrl}/?${params.toString()}`;
  }, [baseUrl, activeCompanySlug, isCategoryScoped, selectedShareCategory, onlyInStockLink]);

  const isGosen = activeCompanySlug === 'gosen';
  const showDvolada = storeSettings.enableDeliveryDvolada ?? isGosen;

  // Available in-stock products count
  const availableCount = inventory.filter((p) => (Number(p.stock) || 0) > 0).length;

  // Render QR Code to Canvas on load or URL change
  useEffect(() => {
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, shareableUrl, {
        width: 220,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      }).catch((err) => {
        console.error('Error generating QR code:', err);
      });
    }
  }, [shareableUrl]);

  // Copy share link handler (with fallback for iOS/WhatsApp webviews where navigator.clipboard may be restricted)
  const handleCopyLink = async () => {
    let copiedOk = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareableUrl);
        copiedOk = true;
      }
    } catch {
      copiedOk = false;
    }

    if (!copiedOk) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareableUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        copiedOk = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copiedOk = false;
      }
    }

    if (copiedOk) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      if (showToast) {
        showToast(
          isCategoryScoped
            ? `¡Enlace de "${selectedShareCategory}" copiado al portapapeles!`
            : '¡Enlace del catálogo copiado al portapapeles!',
          'success'
        );
      }
    } else {
      if (showToast) showToast('No se pudo copiar el enlace automáticamente.', 'error');
    }
  };

  // Share via WhatsApp broadcast/contact (tailored automatically when a single category is selected)
  const handleShareWhatsAppLink = () => {
    const sName = storeSettings.storeName || (isGosen ? 'Tienda Gosén' : 'Mi Tienda');
    const text = isCategoryScoped
      ? `🛍️ *CATÁLOGO DE ${selectedShareCategory.toUpperCase()} — ${sName.toUpperCase()}*\n\n` +
        `¡Hola! Aquí tienes nuestra selección disponible de *${selectedShareCategory}* para que elijas el modelo que más te guste y nos hagas tu pedido directo por WhatsApp:\n\n` +
        `👉 ${shareableUrl}\n\n` +
        `¡Esperamos tu mensaje! ✨`
      : `🛍️ *CATÁLOGO DIGITAL DE ${sName.toUpperCase()}*\n\n` +
        `¡Hola! Te invitamos a conocer nuestro catálogo de productos disponibles en línea. ` +
        `Puedes elegir lo que te guste y hacernos tu pedido directamente por WhatsApp aquí:\n\n` +
        `👉 ${shareableUrl}\n\n` +
        `¡Esperamos tu mensaje! ✨`;

    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    if (showToast) {
      showToast(
        isCategoryScoped
          ? `Abriendo WhatsApp para compartir "${selectedShareCategory}"...`
          : 'Abriendo WhatsApp para compartir el enlace del catálogo...',
        'info'
      );
    }
  };

  // Download QR Code PNG image
  const handleDownloadQR = () => {
    if (!canvasRef.current) return;
    try {
      const imageUri = canvasRef.current.toDataURL('image/png');
      const link = document.createElement('a');
      const storeSlug = (storeSettings.storeName || 'tienda').toLowerCase().replace(/\s+/g, '-');
      const catSlug = isCategoryScoped
        ? `-${selectedShareCategory
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')}`
        : '';
      link.download = `codigo-qr-catalogo-${storeSlug}${catSlug}.png`;
      link.href = imageUri;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (showToast) showToast('¡Código QR descargado como imagen PNG!', 'success');
    } catch {
      if (showToast) showToast('Error al descargar el código QR.', 'error');
    }
  };

  // Save Settings handler
  const handleSaveCatalogSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const effectiveBanks = mergeBankAccountsWithPendingDraft(bankAccounts, pendingBankDraft);
      setBankAccounts(effectiveBanks);
      setPendingBankDraft(null);
      await onSaveSettings({
        ...storeSettings,
        whatsappOrderPhone: whatsappPhone.trim(),
        catalogWelcomeMsg: welcomeMsg.trim(),
        showLocationsInCatalog,
        storeLocations,
        bankAccounts: effectiveBanks,
        catalogAccentColor: catalogAccentColor.trim(),
        catalogHeaderBg: catalogHeaderBg.trim(),
      });
      if (showToast) showToast('¡Ajustes, cuentas bancarias y ubicaciones del Catálogo Digital guardados exitosamente!', 'success');
    } catch (err: any) {
      if (showToast) showToast(`Error al guardar: ${err?.message || err}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 h-full w-full bg-slate-50 overflow-y-auto scroll-container p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 pb-36 md:pb-24">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-emerald-900 via-slate-900 to-slate-900 text-white p-6 rounded-3xl shadow-xl border border-emerald-500/30 space-y-3 relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-48 h-48 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Módulo de Ventas Online & Pedidos</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Catálogo Digital & Enlace de Pedidos WhatsApp
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 font-medium">
              Comparte un solo enlace con tus clientes para que puedan explorar todos tus artículos con stock disponible y pedirte directamente a tu WhatsApp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCatalogPdfModal(true)}
              className="bg-white/10 hover:bg-white/20 text-white px-4 py-3 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-white/20 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Catálogo PDF / Imprimir</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenPreview(
                  isCategoryScoped
                    ? { category: selectedShareCategory, onlyInStock: onlyInStockLink }
                    : { onlyInStock: onlyInStockLink }
                )
              }
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-3 rounded-2xl font-extrabold text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center gap-2 border border-emerald-400/40 cursor-pointer hover:scale-105 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>{isAdminUser ? 'Ver Vista Previa del Cliente' : 'Ver Catálogo Digital'}</span>
            </button>
          </div>
        </div>

        {/* Live inventory pill metrics */}
        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-4 text-xs text-slate-300">
          <span className="flex items-center gap-1.5 bg-slate-800/80 px-3 py-1 rounded-xl border border-slate-700">
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
            <span>Artículos disponibles en catálogo: <strong className="text-white font-bold">{availableCount}</strong></span>
          </span>
          {isAdminUser && (
            <>
              <span className="flex items-center gap-1.5 bg-slate-800/80 px-3 py-1 rounded-xl border border-slate-700">
                <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-400" />
                <span>Recepción de pedidos: <strong className="text-emerald-400 font-bold">{whatsappPhone || storeSettings.phone || 'Configurar número'}</strong></span>
              </span>
              <span className="flex items-center gap-1.5 bg-slate-800/80 px-3 py-1 rounded-xl border border-slate-700">
                <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cuentas bancarias activas: <strong className="text-emerald-400 font-bold">{bankAccounts.length}</strong></span>
              </span>
            </>
          )}
        </div>
      </div>

      <div className={`grid grid-cols-1 ${isAdminUser ? 'lg:grid-cols-3' : 'lg:grid-cols-2 max-w-5xl mx-auto'} gap-6`}>
        {/* Left Column: Shareable Link (& Admin Config when isAdminUser) */}
        <div className={`${isAdminUser ? 'lg:col-span-2' : ''} space-y-6`}>
          {/* Card 1: Enlace Público Generado (Completo o Por Categoría Específica) */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0">
                  <Share2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-base">
                    Enlace Directo del Catálogo
                  </h2>
                  <p className="text-xs text-slate-500">
                    Envía todo el catálogo o selecciona <strong>una sola categoría</strong> (ej. Lavadoras) para generar un enlace exclusivo.
                  </p>
                </div>
              </div>
              {isCategoryScoped && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShareCategory('all');
                    setCategoryFilterSearch('');
                  }}
                  className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Ver Todo</span>
                </button>
              )}
            </div>

            {/* Category Selector for Scoped Links */}
            <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-600" />
                  <span>¿Qué categoría deseas enviar al cliente?</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyInStockLink}
                    onChange={(e) => setOnlyInStockLink(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>Solo artículos con stock disponible</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedShareCategory}
                  onChange={(e) => setSelectedShareCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="all">
                    📦 Catálogo Completo ({inventory.length} artículos · {availableCount} disp.)
                  </option>
                  {categoryStats.map((cat) => (
                    <option key={cat.name} value={cat.name}>
                      🏷️ Solo {cat.name} ({cat.total} artículos · {cat.inStock} disp.)
                    </option>
                  ))}
                </select>

                {categoryStats.length > 6 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={categoryFilterSearch}
                      onChange={(e) => setCategoryFilterSearch(e.target.value)}
                      placeholder="Buscar categoría (ej. Lavadoras)..."
                      className="w-full pl-8 pr-7 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    {categoryFilterSearch && (
                      <button
                        type="button"
                        onClick={() => setCategoryFilterSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Quick tap category chips */}
              {categoryStats.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setSelectedShareCategory('all')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
                      selectedShareCategory === 'all'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    Todos ({inventory.length})
                  </button>
                  {filteredCategoryChips.map((cat) => {
                    const isSelected =
                      selectedShareCategory.toLowerCase() === cat.name.toLowerCase();
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        onClick={() => setSelectedShareCategory(cat.name)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        {cat.name} ({onlyInStockLink ? cat.inStock : cat.total})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Active scoped link summary banner */}
              {isCategoryScoped && selectedCategoryInfo && (
                <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2 text-[11px] font-semibold">
                  <span>
                    ✓ Enlace exclusivo activo: el cliente verá <strong>únicamente "{selectedCategoryInfo.name}"</strong> ({onlyInStockLink ? `${selectedCategoryInfo.inStock} disponibles` : `${selectedCategoryInfo.total} artículos`}).
                  </span>
                </div>
              )}
            </div>

            {/* URL Display & Quick Actions */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <input
                  type="text"
                  readOnly
                  value={shareableUrl}
                  className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono font-bold text-emerald-800 select-all outline-none"
                />

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyLink}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      copied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white shadow-xs'
                    }`}
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? '¡Copiado!' : 'Copiar Enlace'}</span>
                  </button>

                  <a
                    href={shareableUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs transition-colors"
                    title="Abrir enlace en pestaña nueva"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>

              {/* Action Buttons: WhatsApp Broadcast & Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={handleShareWhatsAppLink}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
                >
                  <WhatsAppIcon className="w-4 h-4 fill-white" />
                  <span>
                    {isCategoryScoped
                      ? `Enviar "${selectedShareCategory}" por WhatsApp`
                      : 'Compartir Catálogo por WhatsApp'}
                  </span>
                </button>

                <button
                  onClick={() =>
                    onOpenPreview(
                      isCategoryScoped
                        ? { category: selectedShareCategory, onlyInStock: onlyInStockLink }
                        : { onlyInStock: onlyInStockLink }
                    )
                  }
                  className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Eye className="w-4 h-4 text-emerald-600" />
                  <span>
                    {isCategoryScoped
                      ? `Probar Vista de "${selectedShareCategory}"`
                      : isAdminUser
                      ? 'Probar Vista del Cliente'
                      : 'Ver Catálogo Digital'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Admin-only Configuration Cards: Orders Phone/Welcome/Colors, Bank Accounts & Store Locations */}
          {isAdminUser && (
            <>
              {/* Card 2: Custom Settings Form */}
              <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-base">Configurar Recepción de Pedidos</h2>
                  <p className="text-xs text-slate-500">
                    Personaliza el número de teléfono y el mensaje de bienvenida que verán tus clientes.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveCatalogSettings} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Número de WhatsApp donde recibirás los pedidos <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    placeholder="ej. 9876-5432 o +504 9876-5432"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold text-slate-800 text-xs"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  💡 Los clientes enviarán su lista de productos directamente a este número con un formato ordenado.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mensaje o Banner de Bienvenida del Catálogo
                </label>
                <textarea
                  rows={3}
                  placeholder="ej. ¡Bienvenidos a nuestra tienda! Elige tus productos y solicita envío a domicilio..."
                  value={welcomeMsg}
                  onChange={(e) => setWelcomeMsg(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-800 text-xs"
                />
              </div>

              {/* Catalog Brand Theme Preview & Color Selector */}
              {(() => {
                const effectiveLogo =
                  storeSettings.logoUrl || (isGosen ? '/store-logo.jpg' : '');
                const previewPalette = buildPaletteFromBrandColors(
                  catalogAccentColor || '#d5ab46',
                  catalogHeaderBg || undefined
                );
                return (
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block font-bold text-slate-800 text-xs">
                          Diseño y Colores del Catálogo (Según el Logo de la Tienda)
                        </label>
                        <p className="text-[11px] text-slate-500">
                          Encabezado con emblema circular, categorías y botones adaptados al estilo de tu marca.
                        </p>
                      </div>
                      {effectiveLogo && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await extractPaletteFromLogoSource(effectiveLogo);
                            if (res) {
                              setCatalogAccentColor(res.accentColor);
                              setCatalogHeaderBg(res.headerBg);
                              showToast?.('Colores extraídos automáticamente de tu logo', 'success');
                            } else {
                              setCatalogAccentColor('');
                              setCatalogHeaderBg('');
                              showToast?.('Usando detección automática en vivo para tu logo', 'info');
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          <span>Extraer Color de mi Logo</span>
                        </button>
                      )}
                    </div>

                    <div
                      className="rounded-2xl overflow-hidden border shadow-xs"
                      style={{
                        backgroundColor: previewPalette.pageBg,
                        borderColor: previewPalette.cardBorder,
                      }}
                    >
                      <div
                        className="px-4 py-3 flex items-center justify-between gap-3"
                        style={{
                          backgroundColor: previewPalette.headerBg,
                          borderBottom: `3px solid ${previewPalette.headerBorder}`,
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-11 h-11 rounded-full overflow-hidden shrink-0 flex items-center justify-center"
                            style={{
                              backgroundColor: previewPalette.logoBgColor,
                              border: `2px solid ${previewPalette.logoRingColor}`,
                            }}
                          >
                            {effectiveLogo ? (
                              <img
                                src={effectiveLogo}
                                alt={storeSettings.storeName}
                                className="w-full h-full object-cover rounded-full"
                              />
                            ) : (
                              <Store
                                className="w-5 h-5"
                                style={{ color: previewPalette.headerTitleColor }}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div
                              className="font-black text-sm uppercase tracking-wide truncate"
                              style={{ color: previewPalette.headerTitleColor }}
                            >
                              {storeSettings.storeName || 'MI TIENDA'}
                            </div>
                            <div
                              className="text-[11px] font-medium truncate"
                              style={{ color: previewPalette.headerSubtitleColor }}
                            >
                              Catálogo de productos
                            </div>
                          </div>
                        </div>

                        <span
                          className="px-3 py-1 rounded-full text-[11px] font-extrabold shrink-0"
                          style={{
                            backgroundColor: previewPalette.accentColor,
                            color: previewPalette.accentTextColor,
                          }}
                        >
                          + Agregar
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {CATALOG_THEME_PRESETS.map((preset) => {
                        const isSelected =
                          (catalogAccentColor || '#d5ab46').toLowerCase() ===
                          preset.accentColor.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setCatalogAccentColor(preset.accentColor);
                              setCatalogHeaderBg(preset.headerBg);
                            }}
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: preset.accentColor }}
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}

                      <label className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="color"
                          value={catalogAccentColor || '#d5ab46'}
                          onChange={(e) => {
                            setCatalogAccentColor(e.target.value);
                            setCatalogHeaderBg('');
                          }}
                          className="w-4 h-4 rounded border-0 p-0 cursor-pointer bg-transparent"
                        />
                        <span>Otro color</span>
                      </label>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer transition-all shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Guardando...' : 'Guardar Ajustes del Catálogo'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Card 2B: Cuentas Bancarias para Transferencias en el Catálogo Digital */}
          <StoreBankAccountsEditor
            storeName={storeSettings.storeName || 'Mi Tienda'}
            defaultRtn={storeSettings.storeRtn || ''}
            bankAccounts={bankAccounts}
            onChangeBankAccounts={setBankAccounts}
            onDraftAccountChange={setPendingBankDraft}
            onQuickSave={async (nextBanks) => {
              setPendingBankDraft(null);
              await onSaveSettings({
                ...storeSettings,
                whatsappOrderPhone: whatsappPhone.trim(),
                catalogWelcomeMsg: welcomeMsg.trim(),
                showLocationsInCatalog,
                storeLocations,
                bankAccounts: nextBanks,
              });
            }}
            showToast={showToast}
          />

          {/* Card 3: Ubicación de la Tienda y Sucursales (Google Maps en Catálogo Digital) */}
          <div className="space-y-3">
            <StoreLocationsEditor
              storeName={storeSettings.storeName || 'Mi Tienda'}
              defaultAddress={storeSettings.address || ''}
              defaultPhone={whatsappPhone || storeSettings.phone || ''}
              showLocationsInCatalog={showLocationsInCatalog}
              onToggleShowInCatalog={setShowLocationsInCatalog}
              locations={storeLocations}
              onChangeLocations={setStoreLocations}
              showToast={showToast}
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveCatalogSettings}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl flex items-center gap-2 cursor-pointer transition-all shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Guardando...' : 'Guardar Ubicaciones y Mapa del Catálogo'}</span>
              </button>
            </div>
          </div>
            </>
          )}
        </div>

        {/* Right Column: QR Code Card & Printable Badge */}
        <div className="space-y-6">
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-center">
            <div className="flex items-center justify-center gap-2 pb-3 border-b border-slate-100">
              <QrCode className="w-5 h-5 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-base">Código QR para Imprimir</h3>
            </div>

            <p className="text-xs text-slate-500">
              {isCategoryScoped ? (
                <>
                  Este código QR dirige directamente a la categoría{' '}
                  <strong className="text-emerald-700">{selectedShareCategory}</strong>.
                </>
              ) : (
                'Imprime este código QR para colocarlo en tu mostrador, mesa o publicaciones impresas. Tus clientes solo escanean y acceden al catálogo.'
              )}
            </p>

            {/* QR Canvas Container */}
            <div className="flex justify-center my-2 p-3 bg-slate-50 border border-slate-200 rounded-2xl shadow-inner w-fit mx-auto">
              <canvas ref={canvasRef} className="rounded-xl" />
            </div>

            <button
              type="button"
              onClick={handleDownloadQR}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>
                {isCategoryScoped
                  ? `Descargar QR de ${selectedShareCategory} (PNG)`
                  : 'Descargar Código QR (PNG)'}
              </span>
            </button>
          </div>

          {/* Integrated Delivery Partner Card - D'VOLADA (Only if enabled by SaaS Admin) */}
          {showDvolada && (
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 text-white p-5 rounded-2xl border border-orange-500/40 shadow-md space-y-3">
              <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800">
                <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center font-bold border border-orange-500/30">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-sm">Delivery Integrado</h3>
                  <p className="text-[11px] text-orange-300 font-semibold">Aliado oficial de envíos</p>
                </div>
              </div>

              <div className="bg-white/95 p-2 rounded-xl border border-orange-200/80 flex items-center justify-center shadow-inner">
                <img
                  src="/dvolada-delivery.jpg"
                  alt="D'VOLADA Servicios de Delivery"
                  className="h-14 sm:h-16 object-contain rounded-lg"
                />
              </div>

              <p className="text-xs text-slate-300 leading-relaxed font-medium">
                Los pedidos realizados desde tu catálogo online están vinculados automáticamente con el servicio de entrega a domicilio de <strong>D'VOLADA</strong>.
              </p>

              <div className="pt-1 text-[11px] font-bold text-orange-300 flex items-center gap-1">
                <span>✓ Incluye dirección de envío en mensaje de WhatsApp</span>
              </div>
            </div>
          )}

          {/* Quick Info Tip Box */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-950 space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-emerald-900">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>¿Cómo funciona el Catálogo Digital?</span>
            </div>
            <ul className="space-y-1.5 text-emerald-900/90 list-disc pl-4 leading-relaxed">
              <li>Muestra todos tus productos sincronizados en tiempo real.</li>
              <li>Sincronizado en tiempo real con el inventario de {storeSettings.storeName || (isGosen ? 'Tienda Gosén' : 'tu tienda')}.</li>
              <li>Tus clientes no necesitan registrarse ni descargar ninguna aplicación.</li>
              <li>
                Recibes el detalle exacto de los productos, método de entrega{showDvolada ? <> <strong>D'VOLADA</strong></> : ' (a domicilio o retiro en tienda)'} y dirección listos en tu WhatsApp.
              </li>
            </ul>
          </div>
        </div>
      </div>

      <CatalogPdfBuilderModal
        isOpen={showCatalogPdfModal}
        onClose={() => setShowCatalogPdfModal(false)}
        inventory={inventory}
        storeSettings={storeSettings}
        showToast={showToast}
      />
    </div>
  );
};
