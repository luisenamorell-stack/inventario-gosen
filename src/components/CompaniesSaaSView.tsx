import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  CompanyTenant,
  ActiveTab,
  ALL_COMPANY_MODULES,
  resolveCompanyAllowedModules,
  SubscriptionPaymentRecord,
  SaaSAnnouncement,
  SaaSAnnouncementAccentTheme,
  SaaSAnnouncementDisplayMode,
  SaaSAnnouncementFeatureItem,
  SaaSBankAccount,
  TenantUsageMetrics,
  SaaSGlobalConfig,
  SaaSDemoRequest,
  OFFICIAL_SAAS_DOMAIN,
  getOfficialAppBaseUrl,
  isStoreCreditContractEnabled,
  isStoreDigitalSignatureEnabled,
  isStoreWarrantyModuleEnabled,
  isStoreCreditCalculatorEnabled,
} from '../types';
import {
  normalizeCompanySlug,
  fetchAllTenantsUsageMetrics,
  exportCompanyFullBackup,
  cloneStoreCatalogToTenant,
  seedStarterTemplateToTenant,
  STARTER_INDUSTRY_TEMPLATES,
  getCachedSaaSDemoRequests,
  fetchSaaSDemoRequestsOnce,
  subscribeToSaaSDemoRequests,
  updateSaaSDemoRequestInFirestore,
  deleteSaaSDemoRequestFromFirestore,
  HASHED_PASSWORD_MASK,
  isMaskedOrHashedPassword,
  getAuthHeaders,
} from '../firebase/firestoreService';
import {
  Building2,
  Plus,
  Search,
  Copy,
  Check,
  ShieldCheck,
  Lock,
  Unlock,
  Edit2,
  Trash2,
  Key,
  DollarSign,
  Eye,
  EyeOff,
  X,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  LogOut,
  RefreshCw,
  Ban,
  Sliders,
  Truck,
  PieChart,
  ShoppingCart,
  List,
  Tag,
  Globe,
  FileText,
  ClipboardCheck,
  Users,
  Activity,
  Store,
  Receipt,
  Megaphone,
  Printer,
  Download,
  Send,
  Package,
  Clock,
  Sparkles,
  Bell,
  CreditCard,
  Database,
  TrendingUp,
  Layers,
  Zap,
  Calendar,
  Video,
  PenTool,
  ScrollText,
  UtensilsCrossed,
  Calculator,
  Smartphone,
} from 'lucide-react';
import { WhatsAppIcon } from './SalesView';
import { printHtmlDocument, downloadSaaSReceiptPdf } from '../utils/printPdfService';
import { SecurityAuditPanel } from './SecurityAuditPanel';
import { SaaSContractModal } from './SaaSContractModal';
import { ClientAppKeysDossierModal } from './ClientAppKeysDossierModal';
import { MiAppHNBannerLogo, MiAppHNCashRegisterIcon } from './MiAppHNLogo';
import { WhatsNewModal } from './WhatsNewModal';

export const SAAS_MODULE_OPTIONS: {
  id: ActiveTab;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard y Ganancias', desc: 'Métricas financieras, utilidad neta y resumen', icon: PieChart },
  { id: 'sales', label: 'Ventas y Facturación (POS)', desc: 'Caja registradora, tickets y cobros', icon: ShoppingCart },
  { id: 'restaurant', label: 'Restaurante, Mesas y Comandera', desc: 'Salón visual de mesas, comandas de cocina KDS y POS integrado', icon: UtensilsCrossed },
  { id: 'online-sales', label: 'Ventas Online / Live (TikTok y Redes)', desc: 'Control de ventas por redes, clientes, envíos, costo de guías y ganancias', icon: Video },
  { id: 'recharges', label: 'Recargas Tigo y Claro', desc: 'Control de saldos electrónicos, ventas de recargas/paquetes, gastos y ganancias', icon: Smartphone },
  { id: 'inventory', label: 'Control de Inventario', desc: 'Artículos, fotos, tallas y carga Excel', icon: List },
  { id: 'warehouses', label: 'Bodegas y Traslados', desc: 'Múltiples bodegas, sucursales y traslados con comprobante', icon: Package },
  { id: 'price-checker', label: 'Consultor de Precios', desc: 'Escáner rápido de precios en mostrador', icon: Tag },
  { id: 'catalog', label: 'Catálogo Digital y QR', desc: 'Tienda en línea con pedidos a WhatsApp', icon: Globe },
  { id: 'purchases', label: 'Compras / Facturas', desc: 'Ingreso de mercadería y facturas de compra', icon: FileText },
  { id: 'audit', label: 'Conteo / Auditoría Física', desc: 'Cuadre de inventario físico con escáner', icon: ClipboardCheck },
  { id: 'suppliers', label: 'Directorio Proveedores', desc: 'Agenda y control de proveedores', icon: Truck },
  { id: 'users', label: 'Gestión Colaboradores', desc: 'Creación de cuentas y permisos de empleados', icon: Users },
  { id: 'activity', label: 'Bitácora de Movimientos', desc: 'Historial de auditoría de acciones del personal', icon: Activity },
  { id: 'settings', label: 'Ajustes de Tienda', desc: 'Logo propio, nombre comercial y contraseña', icon: Store },
];

export const SAAS_PLAN_PRESETS: {
  id: string;
  name: string;
  badge: string;
  price: number;
  plan: 'mensual' | 'anual' | 'vitalicio' | 'prueba';
  maxProducts: number;
  maxUsers: number;
  modules: ActiveTab[];
  enableDvolada: boolean;
  enableCreditContract: boolean;
  enableDigitalSignature: boolean;
  enableWarrantyModule: boolean;
  enableCreditCalculator: boolean;
  desc: string;
}[] = [
  {
    id: 'emprendedor',
    name: 'Plan Emprendedor',
    badge: 'Básico POS',
    price: 450,
    plan: 'mensual',
    maxProducts: 250,
    maxUsers: 2,
    modules: ['dashboard', 'sales', 'inventory', 'price-checker', 'settings'],
    enableDvolada: false,
    enableCreditContract: false,
    enableDigitalSignature: false,
    enableWarrantyModule: false,
    enableCreditCalculator: false,
    desc: 'Ideal para negocios pequeños: Inventario + Caja POS (Hasta 250 prod. y 2 colab.)',
  },
  {
    id: 'comercial',
    name: 'Plan Comercial Pro',
    badge: 'Más Vendido',
    price: 650,
    plan: 'mensual',
    maxProducts: 1500,
    maxUsers: 5,
    modules: [
      'dashboard',
      'sales',
      'online-sales',
      'inventory',
      'warehouses',
      'price-checker',
      'catalog',
      'purchases',
      'suppliers',
      'users',
      'settings',
    ],
    enableDvolada: false,
    enableCreditContract: false,
    enableDigitalSignature: false,
    enableWarrantyModule: true,
    enableCreditCalculator: false,
    desc: 'Incluye Garantías por Código, Ventas Online/Live, Bodegas, Catálogo QR, Compras y Proveedores (Hasta 1,500 prod. y 5 colab.)',
  },
  {
    id: 'empresarial',
    name: 'Plan Empresarial Full',
    badge: 'Todo Ilimitado',
    price: 950,
    plan: 'mensual',
    maxProducts: 0,
    maxUsers: 0,
    modules: [...ALL_COMPANY_MODULES],
    enableDvolada: true,
    enableCreditContract: true,
    enableDigitalSignature: true,
    enableWarrantyModule: true,
    enableCreditCalculator: true,
    desc: 'Todos los módulos + Calculadora de Crédito y Ganancias + Garantías + Contrato de Crédito + Firma Digital + Ventas Online/Live + D’Volada',
  },
  {
    id: 'prueba15',
    name: 'Demo Prueba 7 Días',
    badge: '7 Días Gratis',
    price: 0,
    plan: 'prueba',
    maxProducts: 100,
    maxUsers: 2,
    modules: [...ALL_COMPANY_MODULES],
    enableDvolada: false,
    enableCreditContract: false,
    enableDigitalSignature: false,
    enableWarrantyModule: true,
    enableCreditCalculator: false,
    desc: 'Acceso de demostración por 7 días con corte automático al vencer',
  },
];

export function getDaysUntilBilling(nextBillingDate?: string): number | null {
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

export function formatShortDateEs(dateStr?: string): string {
  if (!dateStr) return 'Sin fecha';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const m = Number(parts[1]) - 1;
  return `${parts[2]}/${months[m] || parts[1]}/${parts[0]}`;
}

export function formatRelativeActivityEs(timestamp: number | null | undefined): string {
  if (!timestamp || timestamp <= 0) return 'Sin ventas aún';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Hace unos segundos';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'}`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 30) return `Hace ${diffDays} días`;
  return new Date(timestamp).toLocaleDateString('es-HN', { day: '2-digit', month: 'short' });
}

export function computeNextBillingDateFromCurrent(
  currentBillingDate?: string,
  plan: 'mensual' | 'anual' | 'vitalicio' | 'prueba' = 'mensual'
): string {
  if (plan === 'vitalicio') return '';
  let baseDate = new Date();
  if (currentBillingDate && /^\d{4}-\d{2}-\d{2}$/.test(currentBillingDate.trim())) {
    const [y, m, d] = currentBillingDate.trim().split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!isNaN(parsed.getTime()) && parsed.getTime() > Date.now() - 15 * 86400000) {
      baseDate = parsed;
    }
  }
  const next = new Date(baseDate);
  if (plan === 'anual') {
    next.setFullYear(next.getFullYear() + 1);
  } else if (plan === 'prueba') {
    next.setDate(next.getDate() + 7);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  const yyyy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, '0');
  const dd = String(next.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

interface CompaniesSaaSViewProps {
  companies: CompanyTenant[];
  activeCompanyId: string;
  saasGlobalConfig?: SaaSGlobalConfig;
  onSaveCompany: (company: CompanyTenant) => Promise<void>;
  onDeleteCompany: (slug: string) => Promise<void>;
  onSwitchCompany: (slug: string) => void;
  onSaveSaaSGlobalConfig?: (config: SaaSGlobalConfig) => Promise<void>;
  onLockSuperAdmin?: () => void;
  onLogout?: () => void;
  onRefreshCompanies?: () => void;
  onOpenSalesLanding?: () => void;
  isStandalonePortal?: boolean;
  showToast: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const CompaniesSaaSView: React.FC<CompaniesSaaSViewProps> = ({
  companies,
  activeCompanyId,
  saasGlobalConfig,
  onSaveCompany,
  onDeleteCompany,
  onSwitchCompany,
  onSaveSaaSGlobalConfig,
  onLockSuperAdmin,
  onLogout,
  onRefreshCompanies,
  onOpenSalesLanding,
  isStandalonePortal = false,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring' | 'suspended'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyTenant | null>(null);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [togglingSlug, setTogglingSlug] = useState<string | null>(null);

  // Live Usage Metrics per Tenant
  const [usageMetricsMap, setUsageMetricsMap] = useState<Record<string, TenantUsageMetrics>>({});
  const [isLoadingMetrics, setIsLoadingMetrics] = useState<boolean>(false);

  const loadUsageMetrics = useCallback(async () => {
    if (companies.length === 0) return;
    setIsLoadingMetrics(true);
    try {
      const slugs = companies.map((c) => c.slug);
      const metrics = await fetchAllTenantsUsageMetrics(slugs);
      setUsageMetricsMap(metrics);
    } catch {
      // ignore
    } finally {
      setIsLoadingMetrics(false);
    }
  }, [companies]);

  useEffect(() => {
    loadUsageMetrics();
  }, [loadUsageMetrics]);

  // SaaS Master Key rotation state (stored hashed on backend, never in localStorage)
  const [isEditingMasterKey, setIsEditingMasterKey] = useState(false);
  const [tempMasterKey, setTempMasterKey] = useState('');
  const [isUpdatingMasterKey, setIsUpdatingMasterKey] = useState(false);

  // SaaS Admin WhatsApp, Official Domain, Warning Days & Auto-Suspend Grace Days Config
  const [isEditingSaaSContact, setIsEditingSaaSContact] = useState(false);
  const [tempSaaSPhone, setTempSaaSPhone] = useState(saasGlobalConfig?.saasAdminPhone || '');
  const [tempCustomDomain, setTempCustomDomain] = useState(
    saasGlobalConfig?.customDomain || OFFICIAL_SAAS_DOMAIN
  );
  const [tempWarningDays, setTempWarningDays] = useState(String(saasGlobalConfig?.expiryWarningDays || 5));
  const [tempAutoSuspend, setTempAutoSuspend] = useState<boolean>(
    saasGlobalConfig?.autoSuspendOverdue !== false
  );
  const [tempGraceDays, setTempGraceDays] = useState<string>(
    String(saasGlobalConfig?.gracePeriodDays ?? 3)
  );
  const [isRunningAutoSuspend, setIsRunningAutoSuspend] = useState(false);

  // Bank Accounts Modal State (#4)
  const [showBankAccountsModal, setShowBankAccountsModal] = useState(false);
  const [bankName, setBankName] = useState('BAC Credomatic');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState('Ahorro Lempiras');
  const [holderName, setHolderName] = useState('');
  const [identidadOrRtn, setIdentidadOrRtn] = useState('');
  const [isSavingBank, setIsSavingBank] = useState(false);

  // SaaS Financial Report Modal State (#7)
  const [showSaaSFinancesModal, setShowSaaSFinancesModal] = useState(false);

  // Store Cloner & Starter Templates Modal State (#5)
  const [cloneTargetCompany, setCloneTargetCompany] = useState<CompanyTenant | null>(null);
  const [cloneMode, setCloneMode] = useState<'template' | 'existing'>('template');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<
    keyof typeof STARTER_INDUSTRY_TEMPLATES
  >('ropa_calzado');
  const [sourceCompanySlug, setSourceCompanySlug] = useState<string>('gosen');
  const [cloneIncludeStock, setCloneIncludeStock] = useState<boolean>(false);
  const [cloneIncludePrices, setCloneIncludePrices] = useState<boolean>(true);
  const [isCloningCatalog, setIsCloningCatalog] = useState<boolean>(false);

  // Full Client Backup / Export Modal State (#6)
  const [backupCompany, setBackupCompany] = useState<CompanyTenant | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState<boolean>(false);

  // SaaS Legal Usage Contract Modal State
  const [showContractModal, setShowContractModal] = useState<boolean>(false);
  const [contractModalCompany, setContractModalCompany] = useState<CompanyTenant | null>(null);

  // Client App Keys, Credentials & Full Dossier Handover Modal State
  const [showKeysDossierModal, setShowKeysDossierModal] = useState<boolean>(false);
  const [keysDossierCompany, setKeysDossierCompany] = useState<CompanyTenant | null>(null);

  // SaaS Demo Requests & Prospects Modal State (from https://miapphn.online)
  const [demoRequests, setDemoRequests] = useState<SaaSDemoRequest[]>(() =>
    getCachedSaaSDemoRequests()
  );
  const [showDemoRequestsModal, setShowDemoRequestsModal] = useState<boolean>(false);
  const [demoFilterStatus, setDemoFilterStatus] = useState<'all' | 'pending' | 'demo_created'>('all');
  const [provisioningDemoId, setProvisioningDemoId] = useState<string | null>(null);

  useEffect(() => {
    fetchSaaSDemoRequestsOnce().then(setDemoRequests).catch(() => {});
    const unsub = subscribeToSaaSDemoRequests((list) => {
      setDemoRequests(list);
    });
    return () => unsub();
  }, []);

  const pendingDemoRequestsCount = useMemo(
    () => demoRequests.filter((r) => r.status === 'pending').length,
    [demoRequests]
  );

  const inferStarterTemplateFromBusinessType = (
    bType: string
  ): keyof typeof STARTER_INDUSTRY_TEMPLATES => {
    const lower = (bType || '').toLowerCase();
    if (lower.includes('pulper') || lower.includes('abarrot') || lower.includes('super')) {
      return 'pulperia_abarrotes';
    }
    if (lower.includes('ferret') || lower.includes('repuest') || lower.includes('herram')) {
      return 'ferreteria_repuestos';
    }
    if (lower.includes('farmac') || lower.includes('cosmet') || lower.includes('perfum')) {
      return 'farmacia_cosmeticos';
    }
    if (
      lower.includes('restaur') ||
      lower.includes('comed') ||
      lower.includes('cafe') ||
      lower.includes('pizza') ||
      lower.includes('pollo') ||
      lower.includes('baleada') ||
      lower.includes('pupusa') ||
      lower.includes('comida') ||
      lower.includes('bar')
    ) {
      return 'restaurante_cafeteria';
    }
    return 'ropa_calzado';
  };

  const handleSendDemoCredentialsWhatsApp = (
    req: SaaSDemoRequest,
    slugToUse: string,
    passwordToUse: string,
    expDateStr: string
  ) => {
    const base = getOfficialAppBaseUrl(saasGlobalConfig?.customDomain);
    const storeUrl = `${base}/?empresa=${encodeURIComponent(slugToUse)}`;
    const msg =
      `🎉 *¡BIENVENIDO A TU DEMO DE 7 DÍAS — ${req.businessName.toUpperCase()}!*\n\n` +
      `Hola *${req.contactName}*, hemos activado el sistema para tu negocio *${req.businessName}*.\n\n` +
      `🔗 *Tu Enlace Exclusivo de Acceso:*\n${storeUrl}\n\n` +
      `🔑 *Tus Credenciales de Administrador:*\n` +
      `• *Código de Empresa:* \`${slugToUse}\`\n` +
      `• *Contraseña Administrador:* \`${passwordToUse}\`\n` +
      `• *Vencimiento de Prueba Gratis:* ${formatShortDateEs(expDateStr)} (7 días)\n\n` +
      `📱 *Cómo instalar tu App:* Abre tu enlace exclusivo desde tu celular o computadora para entrar directamente a tu tienda con todos los módulos habilitados.`;

    const cleanPhone = (req.phone || '').replace(/\D/g, '');
    const formattedPhone = cleanPhone.length === 8 ? `504${cleanPhone}` : cleanPhone;
    const waUrl = formattedPhone
      ? `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleInstantCreateDemoFromRequest = async (req: SaaSDemoRequest) => {
    setProvisioningDemoId(req.id);
    try {
      let baseSlug = normalizeCompanySlug(req.businessName);
      if (!baseSlug || baseSlug === 'gosen') {
        baseSlug = `demo-${Math.floor(100 + Math.random() * 900)}`;
      }
      let finalSlug = baseSlug;
      let suffix = 2;
      while (companies.some((c) => c.slug === finalSlug)) {
        finalSlug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const randomPin = Math.floor(1000 + Math.random() * 9000);
      const generatedPassword = `DEMO${randomPin}`;
      const expDate = computeNextBillingDateFromCurrent(undefined, 'prueba');

      const newTenant: CompanyTenant = {
        id: finalSlug,
        name: req.businessName.trim(),
        slug: finalSlug,
        ownerName: req.contactName.trim(),
        phone: req.phone.trim(),
        email: req.email || '',
        plan: 'prueba',
        price: 0,
        nextBillingDate: expDate,
        status: 'active',
        autoSuspend: true,
        adminPassword: generatedPassword,
        logoUrl: '',
        tagline: req.businessType || 'Control de Inventario y Ventas',
        address: req.city || '',
        notes: `Demo solicitado desde miapphn.online (${req.requestCode}) • Plan de interés: ${req.planLabel}${
          req.notes ? ` • Nota: ${req.notes}` : ''
        }`,
        allowedModules: [...ALL_COMPANY_MODULES],
        enableDeliveryDvolada: false,
        maxProducts: 100,
        maxUsers: 2,
        paymentHistory: [],
        createdAt: Date.now(),
        isPrimary: false,
      };

      await onSaveCompany(newTenant);

      // Seed starter industry products so the prospect sees a ready-to-test store
      const tplKey = inferStarterTemplateFromBusinessType(req.businessType);
      await seedStarterTemplateToTenant(tplKey, finalSlug).catch(() => {});

      const updatedReq: SaaSDemoRequest = {
        ...req,
        status: 'demo_created',
        createdTenantSlug: finalSlug,
        createdTenantPassword: generatedPassword,
        updatedAt: Date.now(),
      };
      const updatedList = await updateSaaSDemoRequestInFirestore(updatedReq);
      setDemoRequests(updatedList);
      await loadUsageMetrics();

      showToast(
        `¡Demo creado para "${req.businessName}"! Enviando link y clave por WhatsApp...`,
        'success'
      );
      handleSendDemoCredentialsWhatsApp(updatedReq, finalSlug, generatedPassword, expDate);
    } catch (err: any) {
      showToast('Error al crear cuenta Demo: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setProvisioningDemoId(null);
    }
  };

  const handleUpdateDemoRequestStatus = async (
    req: SaaSDemoRequest,
    newStatus: SaaSDemoRequest['status']
  ) => {
    try {
      const updated = await updateSaaSDemoRequestInFirestore({
        ...req,
        status: newStatus,
      });
      setDemoRequests(updated);
      showToast('Estado de solicitud actualizado.', 'success');
    } catch {
      showToast('No se pudo actualizar la solicitud.', 'error');
    }
  };

  const handleDeleteDemoRequest = async (reqId: string) => {
    try {
      const updated = await deleteSaaSDemoRequestFromFirestore(reqId);
      setDemoRequests(updated);
      showToast('Solicitud eliminada.', 'info');
    } catch {
      showToast('No se pudo eliminar la solicitud.', 'error');
    }
  };

  const handleSaveMasterKey = async () => {
    const clean = tempMasterKey.trim();
    if (clean.length < 6) {
      showToast('La Clave Maestra debe tener al menos 6 caracteres.', 'warning');
      return;
    }
    setIsUpdatingMasterKey(true);
    try {
      const res = await fetch('/api/auth/change-master-key', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ newKey: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.error || 'No se pudo actualizar la Clave Maestra en el servidor.', 'error');
        return;
      }
      try {
        localStorage.removeItem('stockmaster_saas_master_key');
      } catch {}
      setTempMasterKey('');
      setIsEditingMasterKey(false);
      showToast('Clave Maestra SaaS actualizada y protegida con hash scrypt en el servidor.', 'success');
    } catch {
      showToast('Error de conexión al actualizar la Clave Maestra.', 'error');
    } finally {
      setIsUpdatingMasterKey(false);
    }
  };

  const handleSaveSaaSContactConfig = async () => {
    if (!onSaveSaaSGlobalConfig) return;
    const cleanPhone = tempSaaSPhone.replace(/[^\d+]/g, '').trim();
    const cleanDomain = getOfficialAppBaseUrl(tempCustomDomain);
    const days = Math.max(1, Math.min(30, Number(tempWarningDays) || 5));
    const grace = Math.max(0, Math.min(30, Number(tempGraceDays ?? 3)));
    try {
      await onSaveSaaSGlobalConfig({
        ...saasGlobalConfig,
        saasAdminPhone: cleanPhone,
        saasBrandName: saasGlobalConfig?.saasBrandName || 'Administración SaaS',
        customDomain: cleanDomain,
        expiryWarningDays: days,
        autoSuspendOverdue: tempAutoSuspend,
        gracePeriodDays: grace,
        bankAccounts: saasGlobalConfig?.bankAccounts || [],
        announcements: saasGlobalConfig?.announcements || [],
        updatedAt: Date.now(),
      });
      setIsEditingSaaSContact(false);
      showToast(`Configuración guardada. Dominio oficial activo: ${cleanDomain}`, 'success');
    } catch {
      showToast('Error al guardar la configuración SaaS.', 'error');
    }
  };

  // Add Bank Account Handler
  const handleAddBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSaaSGlobalConfig) return;
    if (!bankName.trim() || !accountNumber.trim() || !holderName.trim()) {
      showToast('Completa el banco, número de cuenta y titular.', 'warning');
      return;
    }
    setIsSavingBank(true);
    try {
      const newBank: SaaSBankAccount = {
        id: `bank_${Date.now()}`,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountType: accountType.trim() || 'Ahorro',
        holderName: holderName.trim(),
        identidadOrRtn: identidadOrRtn.trim(),
      };
      const existing = saasGlobalConfig?.bankAccounts || [];
      await onSaveSaaSGlobalConfig({
        saasAdminPhone: saasGlobalConfig?.saasAdminPhone || '',
        saasBrandName: saasGlobalConfig?.saasBrandName || 'Administración SaaS',
        expiryWarningDays: saasGlobalConfig?.expiryWarningDays || 5,
        autoSuspendOverdue: saasGlobalConfig?.autoSuspendOverdue !== false,
        gracePeriodDays: saasGlobalConfig?.gracePeriodDays ?? 3,
        bankAccounts: [...existing, newBank],
        announcements: saasGlobalConfig?.announcements || [],
        updatedAt: Date.now(),
      });
      setAccountNumber('');
      setIdentidadOrRtn('');
      showToast(`Cuenta de ${newBank.bankName} agregada para cobros SaaS`, 'success');
    } catch {
      showToast('Error al guardar cuenta bancaria.', 'error');
    } finally {
      setIsSavingBank(false);
    }
  };

  const handleDeleteBankAccount = async (bankId: string) => {
    if (!onSaveSaaSGlobalConfig || !saasGlobalConfig) return;
    const nextBanks = (saasGlobalConfig.bankAccounts || []).filter((b) => b.id !== bankId);
    await onSaveSaaSGlobalConfig({
      ...saasGlobalConfig,
      bankAccounts: nextBanks,
      updatedAt: Date.now(),
    });
    showToast('Cuenta bancaria eliminada.', 'info');
  };

  // Form state for Create/Edit Client
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState<'mensual' | 'anual' | 'vitalicio' | 'prueba'>('mensual');
  const [price, setPrice] = useState<string>('650');
  const [nextBillingDate, setNextBillingDate] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [tagline, setTagline] = useState('Control de Inventario y Ventas');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'suspended'>('active');
  const [moraReason, setMoraReason] = useState('');
  const [autoSuspendClient, setAutoSuspendClient] = useState<boolean>(true);
  const [allowedModules, setAllowedModules] = useState<ActiveTab[]>(ALL_COMPANY_MODULES);
  const [enableDeliveryDvolada, setEnableDeliveryDvolada] = useState<boolean>(false);
  const [enableCreditContract, setEnableCreditContract] = useState<boolean>(false);
  const [enableDigitalSignature, setEnableDigitalSignature] = useState<boolean>(false);
  const [enableWarrantyModule, setEnableWarrantyModule] = useState<boolean>(false);
  const [enableCreditCalculator, setEnableCreditCalculator] = useState<boolean>(false);
  const [maxProducts, setMaxProducts] = useState<string>('0'); // 0 = Ilimitado
  const [maxUsers, setMaxUsers] = useState<string>('0'); // 0 = Ilimitado
  const [initialStarterTemplate, setInitialStarterTemplate] = useState<string>('none');

  // Quick Permissions & Plan Limits Modal State
  const [permissionsCompany, setPermissionsCompany] = useState<CompanyTenant | null>(null);
  const [permModules, setPermModules] = useState<ActiveTab[]>(ALL_COMPANY_MODULES);
  const [permDeliveryDvolada, setPermDeliveryDvolada] = useState<boolean>(false);
  const [permCreditContract, setPermCreditContract] = useState<boolean>(false);
  const [permDigitalSignature, setPermDigitalSignature] = useState<boolean>(false);
  const [permWarrantyModule, setPermWarrantyModule] = useState<boolean>(false);
  const [permCreditCalculator, setPermCreditCalculator] = useState<boolean>(false);
  const [permMaxProducts, setPermMaxProducts] = useState<string>('0');
  const [permMaxUsers, setPermMaxUsers] = useState<string>('0');
  const [isSavingPerms, setIsSavingPerms] = useState<boolean>(false);
  const [showSecurityLabModal, setShowSecurityLabModal] = useState<boolean>(false);

  // Subscription Payment & Receipt Modal State
  const [paymentCompany, setPaymentCompany] = useState<CompanyTenant | null>(null);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'transferencia' | 'efectivo' | 'tarjeta' | 'otro'>('transferencia');
  const [payReference, setPayReference] = useState<string>('');
  const [payPeriodLabel, setPayPeriodLabel] = useState<string>('');
  const [payNewBillingDate, setPayNewBillingDate] = useState<string>('');
  const [payNotes, setPayNotes] = useState<string>('');
  const [isRecordingPayment, setIsRecordingPayment] = useState<boolean>(false);
  const [selectedReceiptToView, setSelectedReceiptToView] = useState<{
    payment: SubscriptionPaymentRecord;
    company: CompanyTenant;
  } | null>(null);
  const [showAllPaymentsModal, setShowAllPaymentsModal] = useState<boolean>(false);

  // Global / Targeted Announcements Modal State
  const [showAnnouncementsModal, setShowAnnouncementsModal] = useState<boolean>(false);
  const [annTitle, setAnnTitle] = useState<string>('');
  const [annMessage, setAnnMessage] = useState<string>('');
  const [annType, setAnnType] = useState<'info' | 'warning' | 'update' | 'promo'>('update');
  const [annTarget, setAnnTarget] = useState<string>('all');
  const [annDisplayMode, setAnnDisplayMode] = useState<SaaSAnnouncementDisplayMode>('animated-modal');
  const [annVersionLabel, setAnnVersionLabel] = useState<string>('Actualización · Novedades');
  const [annCtaLabel, setAnnCtaLabel] = useState<string>('¡Genial, empezar!');
  const [annAccentTheme, setAnnAccentTheme] = useState<SaaSAnnouncementAccentTheme>('emerald');
  const [annFeatures, setAnnFeatures] = useState<SaaSAnnouncementFeatureItem[]>([]);
  const [previewAnnouncement, setPreviewAnnouncement] = useState<SaaSAnnouncement | null>(null);
  const [isSavingAnnouncement, setIsSavingAnnouncement] = useState<boolean>(false);

  const baseUrl = getOfficialAppBaseUrl(saasGlobalConfig?.customDomain);

  const getCompanyLoginUrl = (companySlug: string) => {
    const clean = normalizeCompanySlug(companySlug);
    return `${baseUrl}/?empresa=${clean}`;
  };

  const saasConsoleLoginUrl = `${baseUrl}/?saas=1`;

  const warningDaysThreshold = saasGlobalConfig?.expiryWarningDays || 5;
  const gracePeriodDays = saasGlobalConfig?.gracePeriodDays ?? 3;
  const isAutoSuspendEnabled = saasGlobalConfig?.autoSuspendOverdue !== false;

  // Format Bank Accounts text for WhatsApp messages
  const formatBankAccountsForWhatsApp = () => {
    const banks = saasGlobalConfig?.bankAccounts || [];
    if (banks.length === 0) return '';
    const lines = banks.map(
      (b) =>
        `🏦 *${b.bankName}* (${b.accountType}): \`${b.accountNumber}\` — Titular: ${b.holderName}${
          b.identidadOrRtn ? ` (ID/RTN: ${b.identidadOrRtn})` : ''
        }`
    );
    return `\n💳 *Cuentas habilitadas para tu pago:*\n${lines.join('\n')}\n`;
  };

  // Detect clients that have exceeded their billing date + grace period
  const overduePastGraceCompanies = useMemo(() => {
    return companies.filter((c) => {
      if (c.slug === 'gosen' || c.plan === 'vitalicio' || c.status === 'suspended') return false;
      if (c.autoSuspend === false) return false;
      const days = getDaysUntilBilling(c.nextBillingDate);
      if (days === null) return false;
      return days < -gracePeriodDays;
    });
  }, [companies, gracePeriodDays]);

  const handleRunBatchAutoSuspend = async () => {
    if (overduePastGraceCompanies.length === 0) return;
    setIsRunningAutoSuspend(true);
    try {
      for (const comp of overduePastGraceCompanies) {
        const days = getDaysUntilBilling(comp.nextBillingDate) || 0;
        await onSaveCompany({
          ...comp,
          status: 'suspended',
          moraReason: `Corte automático: Suscripción vencida el ${formatShortDateEs(
            comp.nextBillingDate
          )} (${Math.abs(days)} días de atraso)`,
          suspendedAt: Date.now(),
        });
      }
      showToast(
        `⛔ Se suspendieron automáticamente ${overduePastGraceCompanies.length} tienda(s) con plazo de gracia vencido.`,
        'warning'
      );
    } catch {
      showToast('Error al ejecutar el corte automático.', 'error');
    } finally {
      setIsRunningAutoSuspend(false);
    }
  };

  const applyPlanPresetToForm = (preset: (typeof SAAS_PLAN_PRESETS)[number]) => {
    setPlan(preset.plan);
    setPrice(String(preset.price));
    setMaxProducts(String(preset.maxProducts));
    setMaxUsers(String(preset.maxUsers));
    setAllowedModules([...preset.modules]);
    setEnableDeliveryDvolada(preset.enableDvolada);
    setEnableCreditContract(preset.enableCreditContract);
    setEnableDigitalSignature(preset.enableDigitalSignature);
    setEnableWarrantyModule(preset.enableWarrantyModule);
    setEnableCreditCalculator(preset.enableCreditCalculator);
    if (preset.plan === 'prueba') {
      const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
      setNextBillingDate(in7Days);
    }
    showToast(`Paquete "${preset.name}" aplicado al formulario`, 'info');
  };

  const openNewModal = () => {
    setEditingCompany(null);
    setName('');
    setSlug('');
    setOwnerName('');
    setPhone('');
    setEmail('');
    setPlan('mensual');
    setPrice('650');
    const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    setNextBillingDate(nextMonth);
    setAdminPassword(`ADMIN${Math.floor(1000 + Math.random() * 9000)}`);
    setTagline('Control de Inventario y Ventas');
    setAddress('');
    setNotes('');
    setStatus('active');
    setMoraReason('');
    setAutoSuspendClient(true);
    setAllowedModules([...ALL_COMPANY_MODULES]);
    setEnableDeliveryDvolada(false);
    setEnableCreditContract(false);
    setEnableDigitalSignature(false);
    setEnableWarrantyModule(true);
    setEnableCreditCalculator(false);
    setMaxProducts('0');
    setMaxUsers('0');
    setInitialStarterTemplate('none');
    setShowModal(true);
  };

  const openEditModal = (comp: CompanyTenant) => {
    setEditingCompany(comp);
    setName(comp.name);
    setSlug(comp.slug);
    setOwnerName(comp.ownerName || '');
    setPhone(comp.phone || '');
    setEmail(comp.email || '');
    setPlan(comp.plan || 'mensual');
    setPrice(String(comp.price || 0));
    setNextBillingDate(comp.nextBillingDate || '');
    setAdminPassword(
      isMaskedOrHashedPassword(comp.adminPassword) ? '' : comp.adminPassword || ''
    );
    setTagline(comp.tagline || 'Control de Inventario y Ventas');
    setAddress(comp.address || '');
    setNotes(comp.notes || '');
    setStatus(comp.status || 'active');
    setMoraReason(comp.moraReason || '');
    setAutoSuspendClient(comp.autoSuspend !== false);
    const effectiveMods = resolveCompanyAllowedModules(comp.allowedModules, {
      enableOnlineSales: comp.enableOnlineSales,
      enableRestaurantModule: comp.enableRestaurantModule,
      enableRechargesModule: comp.enableRechargesModule,
    });
    setAllowedModules(effectiveMods);
    setEnableDeliveryDvolada(
      comp.enableDeliveryDvolada !== undefined ? Boolean(comp.enableDeliveryDvolada) : comp.slug === 'gosen'
    );
    const hasCreditContract = isStoreCreditContractEnabled(undefined, comp);
    const hasDigitalSignature = isStoreDigitalSignatureEnabled(undefined, comp);
    setEnableCreditContract(hasCreditContract);
    setEnableDigitalSignature(hasDigitalSignature);
    setEnableWarrantyModule(isStoreWarrantyModuleEnabled(undefined, comp));
    setEnableCreditCalculator(isStoreCreditCalculatorEnabled(undefined, comp));
    setMaxProducts(String(comp.maxProducts || 0));
    setMaxUsers(String(comp.maxUsers || 0));
    setInitialStarterTemplate('none');
    setShowModal(true);
  };

  const openPermissionsModal = (comp: CompanyTenant) => {
    setPermissionsCompany(comp);
    const effectiveMods = resolveCompanyAllowedModules(comp.allowedModules, {
      enableOnlineSales: comp.enableOnlineSales,
      enableRestaurantModule: comp.enableRestaurantModule,
      enableRechargesModule: comp.enableRechargesModule,
    });
    setPermModules(effectiveMods);
    setPermDeliveryDvolada(
      comp.enableDeliveryDvolada !== undefined ? Boolean(comp.enableDeliveryDvolada) : comp.slug === 'gosen'
    );
    setPermCreditContract(isStoreCreditContractEnabled(undefined, comp));
    setPermDigitalSignature(isStoreDigitalSignatureEnabled(undefined, comp));
    setPermWarrantyModule(isStoreWarrantyModuleEnabled(undefined, comp));
    setPermCreditCalculator(isStoreCreditCalculatorEnabled(undefined, comp));
    setPermMaxProducts(String(comp.maxProducts || 0));
    setPermMaxUsers(String(comp.maxUsers || 0));
  };

  const openPaymentModal = (comp: CompanyTenant) => {
    setPaymentCompany(comp);
    setPayAmount(String(comp.price || 600));
    setPayMethod('transferencia');
    setPayReference('');
    const now = new Date();
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    setPayPeriodLabel(`Suscripción ${comp.plan.toUpperCase()} — ${monthNames[now.getMonth()]} ${now.getFullYear()}`);
    setPayNewBillingDate(computeNextBillingDateFromCurrent(comp.nextBillingDate, comp.plan));
    setPayNotes('');
  };

  const handleToggleFormModule = (modId: ActiveTab) => {
    setAllowedModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    );
  };

  const handleToggleQuickPermModule = (modId: ActiveTab) => {
    setPermModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    );
  };

  const handleSaveQuickPermissions = async () => {
    if (!permissionsCompany) return;
    if (permModules.length === 0) {
      showToast('Selecciona al menos 1 módulo para el cliente.', 'warning');
      return;
    }
    setIsSavingPerms(true);
    try {
      const hasOnlineSales = permModules.includes('online-sales');
      await onSaveCompany({
        ...permissionsCompany,
        allowedModules: permModules,
        enableOnlineSales: hasOnlineSales,
        enableRestaurantModule: permModules.includes('restaurant'),
        enableRechargesModule: permModules.includes('recharges'),
        enableDeliveryDvolada: permDeliveryDvolada,
        enableCreditContract: permCreditContract,
        enableDigitalSignature: permCreditContract ? permDigitalSignature : false,
        enableWarrantyModule: permWarrantyModule,
        enableCreditCalculator: permCreditCalculator,
        maxProducts: Math.max(0, Number(permMaxProducts) || 0),
        maxUsers: Math.max(0, Number(permMaxUsers) || 0),
      });
      showToast(
        `✅ Permisos y funciones actualizados para "${permissionsCompany.name}"`,
        'success'
      );
      setPermissionsCompany(null);
    } catch (err: any) {
      showToast('Error al guardar permisos: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsSavingPerms(false);
    }
  };

  const handleQuickToggleOnlineSalesForClient = async (comp: CompanyTenant) => {
    const currentMods =
      Array.isArray(comp.allowedModules) && comp.allowedModules.length > 0
        ? [...comp.allowedModules]
        : [...ALL_COMPANY_MODULES];
    const currentlyActive =
      comp.enableOnlineSales !== false && currentMods.includes('online-sales');
    const rawNextMods: ActiveTab[] = currentlyActive
      ? currentMods.filter((m) => m !== 'online-sales')
      : Array.from(new Set([...currentMods, 'online-sales']));
    const nextMods: ActiveTab[] = rawNextMods.length > 0 ? rawNextMods : ['sales'];

    try {
      await onSaveCompany({
        ...comp,
        allowedModules: nextMods,
        enableOnlineSales: !currentlyActive,
      });
      showToast(
        !currentlyActive
          ? `🔴 Panel "Ventas Online / Live (TikTok)" ACTIVADO para "${comp.name}"`
          : `⚪ Panel "Ventas Online / Live" DESACTIVADO para "${comp.name}"`,
        !currentlyActive ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar módulo Ventas Online: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  const handleQuickToggleRechargesForClient = async (comp: CompanyTenant) => {
    const effectiveMods = resolveCompanyAllowedModules(comp.allowedModules, {
      enableOnlineSales: comp.enableOnlineSales,
      enableRestaurantModule: comp.enableRestaurantModule,
      enableRechargesModule: comp.enableRechargesModule,
    });
    const currentlyActive =
      comp.enableRechargesModule !== false && effectiveMods.includes('recharges');
    const rawNextMods: ActiveTab[] = currentlyActive
      ? effectiveMods.filter((m) => m !== 'recharges')
      : Array.from(new Set([...effectiveMods, 'recharges']));
    const nextMods: ActiveTab[] = rawNextMods.length > 0 ? rawNextMods : ['sales'];

    try {
      await onSaveCompany({
        ...comp,
        allowedModules: nextMods,
        enableRechargesModule: !currentlyActive,
      });
      showToast(
        !currentlyActive
          ? `📱 Módulo "Recargas Tigo y Claro" ACTIVADO para "${comp.name}"`
          : `⚪ Módulo "Recargas Tigo y Claro" DESACTIVADO para "${comp.name}"`,
        !currentlyActive ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar módulo de Recargas: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  const handleQuickToggleCreditContractForClient = async (comp: CompanyTenant) => {
    const currentlyActive = isStoreCreditContractEnabled(undefined, comp);
    const nextState = !currentlyActive;
    try {
      await onSaveCompany({
        ...comp,
        enableCreditContract: nextState,
        enableDigitalSignature: nextState
          ? comp.enableDigitalSignature !== false
          : false,
      });
      showToast(
        nextState
          ? `📜 Contrato de Crédito + Firma Digital ACTIVADO para "${comp.name}"`
          : `⚪ Contrato de Crédito DESACTIVADO para "${comp.name}"`,
        nextState ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar Contrato de Crédito: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  const handleQuickToggleDigitalSignatureForClient = async (comp: CompanyTenant) => {
    const currentlyActive = isStoreDigitalSignatureEnabled(undefined, comp);
    const nextState = !currentlyActive;
    try {
      await onSaveCompany({
        ...comp,
        enableCreditContract: nextState ? true : comp.enableCreditContract,
        enableDigitalSignature: nextState,
      });
      showToast(
        nextState
          ? `✍️ Firma Digital en Pantalla ACTIVADA para "${comp.name}"`
          : `⚪ Firma Digital en Pantalla DESACTIVADA para "${comp.name}"`,
        nextState ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar Firma Digital: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  const handleQuickToggleWarrantyForClient = async (comp: CompanyTenant) => {
    const currentlyActive = isStoreWarrantyModuleEnabled(undefined, comp);
    const nextState = !currentlyActive;
    try {
      await onSaveCompany({
        ...comp,
        enableWarrantyModule: nextState,
      });
      showToast(
        nextState
          ? `🛡️ Módulo de Garantías y Códigos por Artículo ACTIVADO para "${comp.name}"`
          : `⚪ Módulo de Garantías DESACTIVADO para "${comp.name}"`,
        nextState ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar Garantías: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  const handleQuickToggleCreditCalculatorForClient = async (comp: CompanyTenant) => {
    const currentlyActive = isStoreCreditCalculatorEnabled(undefined, comp);
    const nextState = !currentlyActive;
    try {
      await onSaveCompany({
        ...comp,
        enableCreditCalculator: nextState,
      });
      showToast(
        nextState
          ? `Calculadora de Crédito, Ganancias y Pase a POS ACTIVADA para "${comp.name}"`
          : `Calculadora de Crédito DESACTIVADA para "${comp.name}"`,
        nextState ? 'success' : 'info'
      );
    } catch (err: any) {
      showToast('Error al actualizar Calculadora de Crédito: ' + (err?.message || 'desconocido'), 'error');
    }
  };

  // Clone Catalog or Apply Starter Template Handler (#5)
  const handleExecuteCloneOrTemplate = async () => {
    if (!cloneTargetCompany) return;
    setIsCloningCatalog(true);
    try {
      if (cloneMode === 'template') {
        const count = await seedStarterTemplateToTenant(
          selectedTemplateKey,
          cloneTargetCompany.slug
        );
        const tplName = STARTER_INDUSTRY_TEMPLATES[selectedTemplateKey]?.label || 'Plantilla';
        showToast(
          `✅ Se cargaron ${count} artículos base de "${tplName}" en ${cloneTargetCompany.name}`,
          'success'
        );
      } else {
        const count = await cloneStoreCatalogToTenant(
          sourceCompanySlug,
          cloneTargetCompany.slug,
          {
            includeStock: cloneIncludeStock,
            includePrices: cloneIncludePrices,
          }
        );
        if (count === 0) {
          showToast('La tienda de origen no tiene artículos para clonar.', 'warning');
        } else {
          showToast(
            `✅ Se clonaron ${count} artículos hacia "${cloneTargetCompany.name}" exitosamente`,
            'success'
          );
        }
      }
      setCloneTargetCompany(null);
      await loadUsageMetrics();
    } catch (err: any) {
      showToast('Error al clonar catálogo: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsCloningCatalog(false);
    }
  };

  // Export Full Client Backup JSON or CSV (#6)
  const handleDownloadClientBackupJSON = async (comp: CompanyTenant) => {
    setIsExportingBackup(true);
    try {
      const data = await exportCompanyFullBackup(comp.slug);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `Respaldo_SaaS_${comp.slug}_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(
        `✅ Respaldo completo JSON descargado (${data.inventory.length} prod., ${data.sales.length} ventas)`,
        'success'
      );
      setBackupCompany(null);
    } catch (err: any) {
      showToast('Error al exportar respaldo: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleDownloadClientBackupCSV = async (comp: CompanyTenant) => {
    setIsExportingBackup(true);
    try {
      const data = await exportCompanyFullBackup(comp.slug);
      const escapeCsv = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const invHeaders = ['Codigo', 'Nombre', 'Categoria', 'Talla', 'Proveedor', 'Costo', 'Precio', 'Stock'];
      const invRows = data.inventory.map((p) =>
        [p.code, p.name, p.category, p.size || '', p.supplier || '', p.cost, p.price, p.stock]
          .map(escapeCsv)
          .join(',')
      );

      const salesHeaders = ['Factura', 'Fecha', 'Cliente', 'MetodoPago', 'Items', 'Total', 'Estado', 'Cajero'];
      const salesRows = data.sales.map((s) =>
        [
          s.saleNumber,
          s.date,
          s.customerName || 'Consumidor Final',
          s.paymentMethod,
          s.totalItems,
          s.total,
          s.status,
          s.cashier || '',
        ]
          .map(escapeCsv)
          .join(',')
      );

      const csvContent =
        '\uFEFF' +
        `REPORTE Y RESPALDO DE EMPRESA: ${comp.name} (${comp.slug})\n` +
        `Exportado el: ${new Date().toLocaleString('es-HN')}\n\n` +
        `--- INVENTARIO (${data.inventory.length} ARTICULOS) ---\n` +
        invHeaders.join(',') +
        '\n' +
        invRows.join('\n') +
        `\n\n--- HISTORIAL DE VENTAS (${data.sales.length} REGISTROS) ---\n` +
        salesHeaders.join(',') +
        '\n' +
        salesRows.join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `Reporte_Excel_${comp.slug}_${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`✅ Archivo Excel (CSV) de ${comp.name} descargado`, 'success');
      setBackupCompany(null);
    } catch (err: any) {
      showToast('Error al exportar CSV: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleRecordSubscriptionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentCompany) return;
    const numericAmount = Math.max(0, Number(payAmount) || 0);
    if (numericAmount <= 0 && paymentCompany.plan !== 'vitalicio') {
      showToast('Ingresa un monto válido para el pago.', 'warning');
      return;
    }

    setIsRecordingPayment(true);
    try {
      const existingHistory = Array.isArray(paymentCompany.paymentHistory)
        ? paymentCompany.paymentHistory
        : [];
      const seqNum = String(existingHistory.length + 1).padStart(3, '0');
      const receiptNumber = `SAAS-${paymentCompany.slug.toUpperCase().slice(0, 4)}-${seqNum}`;
      const now = new Date();
      const newRecord: SubscriptionPaymentRecord = {
        id: `pay_${Date.now()}`,
        receiptNumber,
        companySlug: paymentCompany.slug,
        companyName: paymentCompany.name,
        amount: numericAmount,
        plan: paymentCompany.plan,
        paymentMethod: payMethod,
        reference: payReference.trim(),
        periodLabel: payPeriodLabel.trim() || `Renovación ${paymentCompany.plan}`,
        previousBillingDate: paymentCompany.nextBillingDate || '',
        newBillingDate: payNewBillingDate.trim(),
        paidAt: now.getTime(),
        dateFormatted: now.toLocaleDateString('es-HN', {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
        }),
        notes: payNotes.trim(),
      };

      const updatedCompany: CompanyTenant = {
        ...paymentCompany,
        status: 'active',
        moraReason: '',
        suspendedAt: undefined,
        nextBillingDate: payNewBillingDate.trim() || paymentCompany.nextBillingDate,
        paymentHistory: [newRecord, ...existingHistory],
      };

      await onSaveCompany(updatedCompany);
      setPaymentCompany(updatedCompany);
      setSelectedReceiptToView({ payment: newRecord, company: updatedCompany });
      showToast(
        `✅ Pago registrado (${receiptNumber}). Próximo corte actualizado al ${formatShortDateEs(payNewBillingDate)}`,
        'success'
      );
    } catch (err: any) {
      showToast('Error al registrar el pago: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsRecordingPayment(false);
    }
  };

  const handleSendPaymentReceiptWhatsApp = (
    payment: SubscriptionPaymentRecord,
    comp: CompanyTenant
  ) => {
    const msg =
      `🧾 *COMPROBANTE DE PAGO DE SUSCRIPCIÓN SAAS*\n\n` +
      `Hola *${comp.ownerName || comp.name}*, hemos recibido y registrado tu pago exitosamente.\n\n` +
      `• *N° Recibo:* \`${payment.receiptNumber}\`\n` +
      `• *Empresa:* ${comp.name} (\`${comp.slug}\`)\n` +
      `• *Concepto:* ${payment.periodLabel}\n` +
      `• *Monto Pagado:* L. ${payment.amount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}\n` +
      `• *Método:* ${payment.paymentMethod.toUpperCase()}${payment.reference ? ` (Ref: ${payment.reference})` : ''}\n` +
      `• *Estado del Servicio:* ✅ ACTIVO AL DÍA\n` +
      (payment.newBillingDate ? `• *Nueva Fecha de Corte:* *${formatShortDateEs(payment.newBillingDate)}*\n` : '') +
      `\n¡Muchas gracias por tu preferencia! Tu plataforma sigue 100% activa.`;

    const cleanPhone = (comp.phone || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadReceiptPDF = (
    payment: SubscriptionPaymentRecord,
    comp: CompanyTenant
  ) => {
    downloadSaaSReceiptPdf(
      payment,
      comp,
      saasGlobalConfig?.saasBrandName || 'Plataforma de Inventario y Facturación POS'
    );
    showToast(`Comprobante ${payment.receiptNumber}.pdf descargado`, 'success');
  };

  const handlePrintReceiptPDF = (
    payment: SubscriptionPaymentRecord,
    comp: CompanyTenant
  ) => {
    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Recibo SaaS ${payment.receiptNumber} - ${comp.name}</title>
        <style>
          * { box-sizing: border-box; font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; }
          body { margin: 0; padding: 24px; background: #ffffff; color: #0f172a; }
          .card { max-width: 600px; margin: 0 auto; background: #ffffff; border: 2px solid #cbd5e1; border-radius: 16px; padding: 28px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #f1f5f9; padding-bottom: 18px; margin-bottom: 18px; }
          .badge { display: inline-block; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; text-transform: uppercase; }
          .title { font-size: 18px; font-weight: 900; margin: 0; color: #0f172a; }
          .subtitle { font-size: 12px; color: #64748b; margin-top: 4px; }
          .row { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
          .label { color: #64748b; font-weight: 600; }
          .val { color: #0f172a; font-weight: 800; text-align: right; }
          .total-box { margin-top: 18px; background: #0f172a; color: #ffffff; padding: 16px 20px; border-radius: 12px; display: flex; justify-content: space-between; align-items: center; }
          .next-box { margin-top: 14px; background: #f0fdfa; border: 1px solid #99f6e4; color: #0f766e; padding: 12px 16px; border-radius: 10px; font-size: 13px; font-weight: 700; text-align: center; }
          .footer { margin-top: 20px; text-align: center; font-size: 11px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div>
              <h1 class="title">COMPROBANTE DE SUSCRIPCIÓN SAAS</h1>
              <div class="subtitle">${saasGlobalConfig?.saasBrandName || 'Plataforma de Inventario y Facturación POS'}</div>
            </div>
            <div style="text-align: right;">
              <span class="badge">PAGADO • ACTIVO</span>
              <div style="font-family: monospace; font-weight: 900; font-size: 14px; margin-top: 6px;">${payment.receiptNumber}</div>
              <div style="font-size: 11px; color: #64748b;">Fecha: ${payment.dateFormatted}</div>
            </div>
          </div>

          <div class="row"><span class="label">Empresa / Negocio Cliente:</span><span class="val">${comp.name} (ID: ${comp.slug})</span></div>
          <div class="row"><span class="label">Propietario / Contacto:</span><span class="val">${comp.ownerName || 'Propietario'} ${comp.phone ? `• ${comp.phone}` : ''}</span></div>
          <div class="row"><span class="label">Concepto / Período:</span><span class="val">${payment.periodLabel}</span></div>
          <div class="row"><span class="label">Modalidad de Plan:</span><span class="val" style="text-transform: uppercase;">${payment.plan}</span></div>
          <div class="row"><span class="label">Método de Pago:</span><span class="val" style="text-transform: uppercase;">${payment.paymentMethod} ${payment.reference ? `(${payment.reference})` : ''}</span></div>
          ${payment.previousBillingDate ? `<div class="row"><span class="label">Fecha de Corte Anterior:</span><span class="val">${formatShortDateEs(payment.previousBillingDate)}</span></div>` : ''}
          ${payment.notes ? `<div class="row"><span class="label">Observaciones:</span><span class="val">${payment.notes}</span></div>` : ''}

          <div class="total-box">
            <span style="font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8;">Total Recibido</span>
            <span style="font-size: 22px; font-weight: 900; color: #34d399;">L. ${payment.amount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}</span>
          </div>

          ${
            payment.newBillingDate
              ? `<div class="next-box">📅 Nueva Fecha de Próximo Corte / Renovación: <strong>${formatShortDateEs(payment.newBillingDate)}</strong></div>`
              : `<div class="next-box">✅ Licencia Vitalicia Activa</div>`
          }

          <div class="footer">
            Recibo generado digitalmente por la Consola Central SaaS • Gracias por su pago.
          </div>
        </div>
      </body>
      </html>
    `;
    printHtmlDocument(html, `Recibo SaaS ${payment.receiptNumber}`, 'letter');
  };

  // Global / Targeted Announcements Handlers
  const handleLoadRecentFeaturesPreset = () => {
    setAnnDisplayMode('animated-modal');
    setAnnType('update');
    setAnnAccentTheme('violet');
    setAnnVersionLabel('Nuevas funciones disponibles');
    setAnnTitle('¡Tu sistema acaba de mejorar!');
    setAnnMessage('Activamos nuevas herramientas para que vendas más rápido, tengas mejor control y atiendas mejor a tus clientes.');
    setAnnCtaLabel('¡Genial, explorar!');
    setAnnFeatures([
      {
        emoji: '📋',
        title: 'Sistema de Apartados con contrato legal',
        description: 'Planes semanales, quincenales o mensuales con abonos, tickets y contrato con firmas digitales.',
      },
      {
        emoji: '📈',
        title: 'Top Más Vendidos y Artículos Estancados',
        description: 'Descubre al instante qué productos se mueven más y cuáles necesitan promoción.',
      },
      {
        emoji: '🛡️',
        title: 'Garantía por artículo al facturar',
        description: 'Elige exactamente qué productos llevan garantía en cada venta.',
      },
      {
        emoji: '✨',
        title: 'Ventas más limpia con Más funciones',
        description: 'Una barra superior más simple y adaptable en computadora y celular.',
      },
    ]);
  };

  const handleAddAnnFeature = () => {
    if (annFeatures.length >= 6) {
      showToast('Máximo 6 funciones destacadas por anuncio.', 'warning');
      return;
    }
    setAnnFeatures((prev) => [...prev, { emoji: '🚀', title: '', description: '' }]);
  };

  const handleUpdateAnnFeature = (
    idx: number,
    field: keyof SaaSAnnouncementFeatureItem,
    val: string
  ) => {
    setAnnFeatures((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const handleRemoveAnnFeature = (idx: number) => {
    setAnnFeatures((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildDraftAnnouncement = (): SaaSAnnouncement => {
    const cleanFeatures = annFeatures
      .map((f) => ({
        emoji: f.emoji?.trim() || '✨',
        title: f.title.trim(),
        description: f.description?.trim() || undefined,
      }))
      .filter((f) => f.title.length > 0);

    return {
      id: `ann_${Date.now()}`,
      title: annTitle.trim() || '¡Nuevas funciones disponibles!',
      message:
        annMessage.trim() ||
        'Descubre las nuevas mejoras activadas en tu sistema para agilizar tu trabajo diario.',
      type: annType,
      targetCompanySlug: annTarget,
      isActive: true,
      createdAt: Date.now(),
      author: 'Administrador SaaS',
      displayMode: annDisplayMode,
      versionLabel: annDisplayMode === 'animated-modal' ? annVersionLabel.trim() || undefined : undefined,
      ctaLabel: annDisplayMode === 'animated-modal' ? annCtaLabel.trim() || undefined : undefined,
      accentTheme: annDisplayMode === 'animated-modal' ? annAccentTheme : undefined,
      features:
        annDisplayMode === 'animated-modal' && cleanFeatures.length > 0
          ? cleanFeatures
          : undefined,
    };
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSaaSGlobalConfig) return;
    if (!annTitle.trim() || !annMessage.trim()) {
      showToast('Escribe el título y el mensaje del comunicado.', 'warning');
      return;
    }
    setIsSavingAnnouncement(true);
    try {
      const newAnn = buildDraftAnnouncement();
      const currentList = saasGlobalConfig?.announcements || [];
      await onSaveSaaSGlobalConfig({
        ...(saasGlobalConfig || {}),
        saasAdminPhone: saasGlobalConfig?.saasAdminPhone || '',
        saasBrandName: saasGlobalConfig?.saasBrandName || 'Administración SaaS',
        expiryWarningDays: saasGlobalConfig?.expiryWarningDays || 5,
        autoSuspendOverdue: saasGlobalConfig?.autoSuspendOverdue !== false,
        gracePeriodDays: saasGlobalConfig?.gracePeriodDays ?? 3,
        bankAccounts: saasGlobalConfig?.bankAccounts || [],
        announcements: [newAnn, ...currentList],
        updatedAt: Date.now(),
      });
      setAnnTitle('');
      setAnnMessage('');
      setAnnFeatures([]);
      showToast(
        newAnn.displayMode === 'animated-modal'
          ? annTarget === 'all'
            ? '🚀 Anuncio animado enviado a TODAS las tiendas activas'
            : `🚀 Anuncio animado enviado a la tienda "${annTarget}"`
          : annTarget === 'all'
          ? '📢 Comunicado enviado a TODAS las tiendas activas'
          : `📢 Comunicado enviado a la tienda "${annTarget}"`,
        'success'
      );
    } catch {
      showToast('Error al publicar comunicado.', 'error');
    } finally {
      setIsSavingAnnouncement(false);
    }
  };

  const handleToggleAnnouncementActive = async (annId: string) => {
    if (!onSaveSaaSGlobalConfig || !saasGlobalConfig) return;
    const updated = (saasGlobalConfig.announcements || []).map((a) =>
      a.id === annId ? { ...a, isActive: !a.isActive } : a
    );
    await onSaveSaaSGlobalConfig({
      ...saasGlobalConfig,
      announcements: updated,
      updatedAt: Date.now(),
    });
  };

  const handleToggleAnnouncementDisplayMode = async (annId: string) => {
    if (!onSaveSaaSGlobalConfig || !saasGlobalConfig) return;
    const target = (saasGlobalConfig.announcements || []).find((a) => a.id === annId);
    if (!target) return;
    const nextMode: SaaSAnnouncementDisplayMode =
      target.displayMode === 'animated-modal' ? 'banner' : 'animated-modal';
    const updated = (saasGlobalConfig.announcements || []).map((a) =>
      a.id === annId
        ? {
            ...a,
            displayMode: nextMode,
            accentTheme: a.accentTheme || 'emerald',
            versionLabel: a.versionLabel || 'Nuevas funciones disponibles',
            ctaLabel: a.ctaLabel || '¡Genial, empezar!',
          }
        : a
    );
    await onSaveSaaSGlobalConfig({
      ...saasGlobalConfig,
      announcements: updated,
      updatedAt: Date.now(),
    });
    showToast(
      nextMode === 'animated-modal'
        ? '✨ Convertido a Animación de pantalla completa para tus clientes.'
        : 'Cambiado a banner superior.',
      'success'
    );
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    if (!onSaveSaaSGlobalConfig || !saasGlobalConfig) return;
    const updated = (saasGlobalConfig.announcements || []).filter((a) => a.id !== annId);
    await onSaveSaaSGlobalConfig({
      ...saasGlobalConfig,
      announcements: updated,
      updatedAt: Date.now(),
    });
    showToast('Comunicado eliminado.', 'info');
  };

  const handleNameChange = (val: string) => {
    setName(val);
    if (!editingCompany) {
      setSlug(normalizeCompanySlug(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanSlug = normalizeCompanySlug(slug || name);
    const cleanPass = adminPassword.trim();

    if (!cleanName) {
      showToast('Ingresa el nombre comercial del negocio.', 'warning');
      return;
    }
    if (!cleanSlug) {
      showToast('Ingresa un código único para la empresa.', 'warning');
      return;
    }
    const hasExistingPass = Boolean(
      editingCompany && isMaskedOrHashedPassword(editingCompany.adminPassword)
    );
    if (!cleanPass && !hasExistingPass) {
      showToast('Asigna una contraseña de Administrador para este cliente.', 'warning');
      return;
    }
    if (allowedModules.length === 0) {
      showToast('Selecciona al menos un módulo permitido para este cliente.', 'warning');
      return;
    }

    if (!editingCompany && companies.some((c) => c.slug === cleanSlug)) {
      showToast(`El código de empresa "${cleanSlug}" ya está en uso. Elige otro.`, 'error');
      return;
    }

    setIsSaving(true);
    try {
      const safeLogo =
        cleanSlug === 'gosen'
          ? editingCompany?.logoUrl || '/store-logo.jpg'
          : editingCompany?.logoUrl && editingCompany.logoUrl !== '/store-logo.jpg'
          ? editingCompany.logoUrl
          : '';

      const payload: CompanyTenant = {
        id: cleanSlug,
        name: cleanName,
        slug: cleanSlug,
        ownerName: ownerName.trim() || 'Propietario',
        phone: phone.trim(),
        email: email.trim(),
        plan,
        price: Math.max(0, Number(price) || 0),
        nextBillingDate: nextBillingDate.trim(),
        status,
        moraReason:
          status === 'suspended'
            ? moraReason.trim() || 'Mensualidad / Renovación vencida (En Mora)'
            : '',
        suspendedAt: status === 'suspended' ? Date.now() : undefined,
        autoSuspend: autoSuspendClient,
        adminPassword: cleanPass || HASHED_PASSWORD_MASK,
        logoUrl: safeLogo,
        tagline: tagline.trim() || 'Control de Inventario y Ventas',
        address: address.trim(),
        notes: notes.trim(),
        allowedModules,
        enableOnlineSales: allowedModules.includes('online-sales'),
        enableRestaurantModule: allowedModules.includes('restaurant'),
        enableRechargesModule: allowedModules.includes('recharges'),
        enableDeliveryDvolada,
        enableCreditContract,
        enableDigitalSignature: enableCreditContract ? enableDigitalSignature : false,
        enableWarrantyModule,
        enableCreditCalculator,
        maxProducts: Math.max(0, Number(maxProducts) || 0),
        maxUsers: Math.max(0, Number(maxUsers) || 0),
        paymentHistory: editingCompany?.paymentHistory || [],
        contractData: editingCompany?.contractData,
        clientRtnOrId: editingCompany?.clientRtnOrId,
        createdAt: editingCompany?.createdAt || Date.now(),
        isPrimary: cleanSlug === 'gosen',
      };

      await onSaveCompany(payload);

      if (
        !editingCompany &&
        initialStarterTemplate !== 'none' &&
        initialStarterTemplate in STARTER_INDUSTRY_TEMPLATES
      ) {
        await seedStarterTemplateToTenant(
          initialStarterTemplate as keyof typeof STARTER_INDUSTRY_TEMPLATES,
          cleanSlug
        );
      }

      setShowModal(false);
      await loadUsageMetrics();
      showToast(
        editingCompany
          ? `Cliente "${cleanName}" actualizado correctamente`
          : `¡Cliente "${cleanName}" creado con su base de datos, límites y funciones personalizadas!`,
        status === 'suspended' ? 'warning' : 'success'
      );
    } catch (err: any) {
      showToast('Error al guardar empresa: ' + (err?.message || 'desconocido'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // 1-Click Disable for Mora / Reactivate Client
  const handleToggleMoraStatus = async (comp: CompanyTenant) => {
    const nextStatus = comp.status === 'active' ? 'suspended' : 'active';
    setTogglingSlug(comp.slug);
    try {
      await onSaveCompany({
        ...comp,
        status: nextStatus,
        moraReason:
          nextStatus === 'suspended'
            ? comp.moraReason || 'Servicio en mora por pago/renovación pendiente'
            : '',
        suspendedAt: nextStatus === 'suspended' ? Date.now() : undefined,
      });
      showToast(
        nextStatus === 'active'
          ? `✅ Servicio reactivado para "${comp.name}". Ya pueden entrar a la app.`
          : `⛔ "${comp.name}" puesto EN MORA. Su acceso a la app ha sido deshabilitado inmediatamente.`,
        nextStatus === 'active' ? 'success' : 'warning'
      );
    } catch {
      showToast('No se pudo cambiar el estado del cliente.', 'error');
    } finally {
      setTogglingSlug(null);
    }
  };

  const handleCopyAccessLink = async (comp: CompanyTenant) => {
    const url = getCompanyLoginUrl(comp.slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(comp.slug);
      setTimeout(() => setCopiedSlug(null), 2200);
      showToast(`Enlace de acceso de ${comp.name} copiado`, 'success');
    } catch {
      showToast('No se pudo copiar el enlace', 'error');
    }
  };

  const handleSendCredentialsWhatsApp = (comp: CompanyTenant) => {
    const loginUrl = getCompanyLoginUrl(comp.slug);
    const catalogUrl = `${baseUrl}/?empresa=${normalizeCompanySlug(comp.slug)}&catalogo=1`;

    const msg =
      `🚀 *BIENVENIDO A TU SISTEMA DE INVENTARIO Y FACTURACIÓN POS*\n\n` +
      `Hola *${comp.ownerName || comp.name}*, tu plataforma para *${comp.name}* ya está activa y lista para usar con su base de datos privada.\n\n` +
      `🔗 *Enlace directo a tu sistema:*\n${loginUrl}\n\n` +
      `🔑 *Tus datos de ingreso (Administrador):*\n` +
      `• *Código de Empresa:* \`${comp.slug}\`\n` +
      `• *Contraseña Admin:* \`${
        isMaskedOrHashedPassword(comp.adminPassword)
          ? 'Protegida (solicita actualización si fue olvidada)'
          : comp.adminPassword
      }\`\n\n` +
      `🛍️ *Tu Catálogo Digital para Clientes:*\n${catalogUrl}\n\n` +
      `Desde el módulo *Ajustes Tienda* puedes subir tu logo, cambiar tu contraseña y crear cuentas para tus colaboradores.`;

    const cleanPhone = (comp.phone || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSendMoraNoticeWhatsApp = (comp: CompanyTenant) => {
    const banksSection = formatBankAccountsForWhatsApp();
    const msg =
      `⚠️ *AVISO DE SUSPENSIÓN POR MORA — ${comp.name.toUpperCase()}*\n\n` +
      `Hola *${comp.ownerName || comp.name}*, te informamos que el acceso al sistema de inventario y facturación para *${comp.name}* (Código: \`${comp.slug}\`) se encuentra temporalmente *DESHABILITADO POR MORA / PAGO PENDIENTE*.\n\n` +
      `• *Plan:* ${comp.plan.toUpperCase()}\n` +
      `• *Monto pendiente:* L. ${Number(comp.price || 0).toLocaleString('es-HN', { minimumFractionDigits: 2 })}\n` +
      (comp.nextBillingDate ? `• *Fecha de corte:* ${formatShortDateEs(comp.nextBillingDate)}\n` : '') +
      banksSection +
      `\nEn cuanto realices tu pago de renovación y nos envíes el comprobante, reactivaremos tu acceso de forma inmediata. ¡Tus datos e inventario están 100% resguardados!`;

    const cleanPhone = (comp.phone || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSendExpiryReminderWhatsApp = (comp: CompanyTenant, daysLeft: number) => {
    const banksSection = formatBankAccountsForWhatsApp();
    const msg =
      `🔔 *RECORDATORIO DE PRÓXIMO VENCIMIENTO — ${comp.name.toUpperCase()}*\n\n` +
      `Hola *${comp.ownerName || comp.name}*, te recordamos cordialmente que la suscripción de tu sistema para *${comp.name}* (\`${comp.slug}\`) ${
        daysLeft < 0
          ? `venció el *${formatShortDateEs(comp.nextBillingDate)}*`
          : daysLeft === 0
          ? `vence *HOY (${formatShortDateEs(comp.nextBillingDate)})*`
          : `vence en *${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}* (${formatShortDateEs(comp.nextBillingDate)})`
      }.\n\n` +
      `• *Cuota de Renovación:* L. ${Number(comp.price || 0).toLocaleString('es-HN', { minimumFractionDigits: 2 })}\n` +
      banksSection +
      `\nPor favor envíanos tu comprobante de pago por esta vía para actualizar tu fecha de corte y evitar interrupciones en tu servicio.`;

    const cleanPhone = (comp.phone || '').replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const filteredCompanies = useMemo(() => {
    return companies.filter((c) => {
      if (statusFilter === 'active' && c.status !== 'active') return false;
      if (statusFilter === 'suspended' && c.status !== 'suspended') return false;
      if (statusFilter === 'expiring') {
        const d = getDaysUntilBilling(c.nextBillingDate);
        if (c.status !== 'active' || d === null || d > warningDaysThreshold) return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.ownerName || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [companies, searchQuery, statusFilter, warningDaysThreshold]);

  const allPaymentsList = useMemo(() => {
    const list: { payment: SubscriptionPaymentRecord; company: CompanyTenant }[] = [];
    companies.forEach((comp) => {
      if (Array.isArray(comp.paymentHistory)) {
        comp.paymentHistory.forEach((pay) => {
          list.push({ payment: pay, company: comp });
        });
      }
    });
    return list.sort((a, b) => b.payment.paidAt - a.payment.paidAt);
  }, [companies]);

  const stats = useMemo(() => {
    const total = companies.length;
    const active = companies.filter((c) => c.status === 'active').length;
    const suspended = companies.filter((c) => c.status === 'suspended').length;
    const expiringSoon = companies.filter((c) => {
      if (c.status !== 'active') return false;
      const d = getDaysUntilBilling(c.nextBillingDate);
      return d !== null && d <= warningDaysThreshold;
    }).length;
    const monthlyRevenue = companies
      .filter((c) => c.status === 'active')
      .reduce((acc, c) => acc + (Number(c.price) || 0), 0);
    const totalHistoricalCollected = allPaymentsList.reduce(
      (acc, item) => acc + (Number(item.payment.amount) || 0),
      0
    );

    // Current Month Collected vs Pending (#7 SaaS Financial Analytics)
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const collectedThisMonth = allPaymentsList
      .filter((item) => item.payment.paidAt >= currentMonthStart)
      .reduce((acc, item) => acc + (Number(item.payment.amount) || 0), 0);

    const atRiskMoraAmount = companies
      .filter((c) => c.status === 'suspended')
      .reduce((acc, c) => acc + (Number(c.price) || 0), 0);

    // Last 6 months breakdown
    const monthlyBreakdown: { label: string; total: number; count: number }[] = [];
    const shortMonths = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const start = d.getTime();
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
      const matching = allPaymentsList.filter(
        (it) => it.payment.paidAt >= start && it.payment.paidAt <= end
      );
      monthlyBreakdown.push({
        label: `${shortMonths[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
        total: matching.reduce((s, it) => s + (Number(it.payment.amount) || 0), 0),
        count: matching.length,
      });
    }

    return {
      total,
      active,
      suspended,
      expiringSoon,
      monthlyRevenue,
      totalHistoricalCollected,
      collectedThisMonth,
      atRiskMoraAmount,
      monthlyBreakdown,
    };
  }, [companies, warningDaysThreshold, allPaymentsList]);

  const togglePasswordVisibility = (companySlug: string) => {
    setVisiblePasswords((prev) => ({ ...prev, [companySlug]: !prev[companySlug] }));
  };

  const activeAnnouncementsCount = (saasGlobalConfig?.announcements || []).filter(
    (a) => a.isActive
  ).length;

  const bankAccountsCount = (saasGlobalConfig?.bankAccounts || []).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-100">
      {/* Standalone SaaS Super-Admin Top Header Bar */}
      {isStandalonePortal && (
        <header className="bg-slate-950 text-white px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 shadow-md">
          <div className="flex items-center gap-3.5 min-w-0">
            <MiAppHNBannerLogo className="h-9 sm:h-11 w-auto shrink-0" alt="MIAPPHN" />
            <div className="min-w-0 border-l border-slate-800 pl-3.5">
              <div className="flex items-center gap-2">
                <span className="font-black text-xs sm:text-sm tracking-wide text-white truncate">
                  CONSOLA CENTRAL SAAS
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-400/30">
                  Control y Monetización
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Gestión de clientes, salud en vivo, paquetes de planes, cuentas de cobro, clonador y respaldos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onRefreshCompanies) onRefreshCompanies();
                loadUsageMetrics();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-bold transition-colors cursor-pointer"
              title="Sincronizar lista de clientes y métricas en vivo desde la nube"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-teal-400 ${isLoadingMetrics ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-400" />
                <span>Cerrar Sesión SaaS</span>
              </button>
            )}
          </div>
        </header>
      )}

      <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 max-w-7xl w-full mx-auto">
        {/* Main Action Header */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <MiAppHNCashRegisterIcon
              className="w-11 h-11 rounded-2xl"
              iconClassName="w-8 h-8"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  MIAPPHN • Administración SaaS: Planes, Salud en Vivo, Cobros y Respaldos
                </h1>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Monitorea el uso en vivo de cada tienda, configura corte automático por mora, clona catálogos y administra tus finanzas SaaS.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setShowDemoRequestsModal(true)}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl font-extrabold text-xs border shadow-xs transition-all cursor-pointer ${
                pendingDemoRequestsCount > 0
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500 animate-pulse'
                  : 'bg-emerald-950 hover:bg-slate-900 text-emerald-300 border-emerald-500/40'
              }`}
              title="Ver prospectos y solicitudes de Demo registradas en el portal oficial miapphn.online"
            >
              <Sparkles className="w-4 h-4" />
              <span>Solicitudes Demo</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  pendingDemoRequestsCount > 0
                    ? 'bg-white text-rose-700'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {demoRequests.length}
              </span>
            </button>

            {onOpenSalesLanding && (
              <button
                type="button"
                onClick={onOpenSalesLanding}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-extrabold text-xs shadow-xs transition-all cursor-pointer"
                title="Abrir el Panel Oficial de Venta de la App en miapphn.online"
              >
                <Globe className="w-4 h-4 text-teal-100" />
                <span>Portal de Ventas</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setKeysDossierCompany(companies[0] || null);
                setShowKeysDossierModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-xs transition-all cursor-pointer"
              title="Entregar al cliente las llaves de su App: enlaces, código, contraseñas, usuarios, bodegas, contrato y expediente en PDF o WhatsApp"
            >
              <Key className="w-4 h-4 text-slate-950" />
              <span>Entregar Llaves App</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setContractModalCompany(companies[0] || null);
                setShowContractModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs border border-slate-700 shadow-xs transition-all cursor-pointer"
              title="Crear, personalizar, imprimir en hoja Carta o descargar en PDF el Contrato de Licencia y Uso de la App"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Contratos de Uso</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSaaSFinancesModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs shadow-xs transition-all cursor-pointer"
            >
              <TrendingUp className="w-4 h-4 text-indigo-200" />
              <span>Mis Finanzas SaaS</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBankAccountsModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-950 font-extrabold text-xs border border-emerald-300 transition-all cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-emerald-600" />
              <span>Mis Cuentas de Cobro ({bankAccountsCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAnnouncementsModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-extrabold text-xs border border-amber-300 transition-all cursor-pointer"
            >
              <Megaphone className="w-4 h-4 text-amber-600" />
              <span>Anuncios</span>
              {activeAnnouncementsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[10px] font-black">
                  {activeAnnouncementsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAllPaymentsModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 font-extrabold text-xs border border-teal-200 transition-all cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-teal-600" />
              <span>Recibos ({allPaymentsList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSecurityLabModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-emerald-400 font-extrabold text-xs border border-emerald-500/40 shadow-xs transition-all cursor-pointer"
              title="Laboratorio de Seguridad y Aislamiento Multi-Tienda"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Blindaje</span>
            </button>

            {!isStandalonePortal && onLockSuperAdmin && (
              <button
                type="button"
                onClick={onLockSuperAdmin}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs border border-slate-200 transition-all cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-slate-600" />
                <span>Salir</span>
              </button>
            )}

            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Cliente / Empresa</span>
            </button>
          </div>
        </div>

        {/* Pending Demo Requests Banner from miapphn.online */}
        {pendingDemoRequestsCount > 0 && (
          <div className="bg-emerald-950 text-white rounded-2xl border border-emerald-500/50 p-3.5 sm:p-4 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="text-xs">
                <div className="font-black text-emerald-200 text-sm">
                  🚀 Tienes {pendingDemoRequestsCount} Solicitud(es) de Demo Pendiente(s) desde miapphn.online
                </div>
                <p className="text-emerald-100/80 mt-0.5">
                  Nuevos prospectos registraron sus datos en tu página de ventas. Crea su cuenta Demo de 7 días con 1 clic y envíales su link por WhatsApp.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowDemoRequestsModal(true)}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shrink-0 cursor-pointer transition-all"
            >
              Ver Solicitudes ({pendingDemoRequestsCount})
            </button>
          </div>
        )}

        {/* Automatic Suspension Alert Strip if any client is past their grace period */}
        {isAutoSuspendEnabled && overduePastGraceCompanies.length > 0 && (
          <div className="bg-rose-950 text-white rounded-2xl border border-rose-500/50 p-3.5 sm:p-4 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-300 shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div className="text-xs">
                <div className="font-black text-rose-200 text-sm">
                  🤖 Corte Automático Detectó {overduePastGraceCompanies.length} Tienda(s) con Días de Gracia Vencidos
                </div>
                <p className="text-rose-100/80 mt-0.5">
                  Superaron su fecha de corte más los <strong>{gracePeriodDays} días de gracia</strong>:{' '}
                  <strong>{overduePastGraceCompanies.map((c) => c.name).join(', ')}</strong>.
                  Nota: Su pantalla ya se bloquea automáticamente al intentar entrar, o puedes marcarlas como suspendidas en lote:
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isRunningAutoSuspend}
              onClick={handleRunBatchAutoSuspend}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shrink-0 cursor-pointer shadow-sm"
            >
              {isRunningAutoSuspend
                ? 'Suspendiendo...'
                : `Suspender ${overduePastGraceCompanies.length} Vencida(s) Ahora`}
            </button>
          </div>
        )}

        {/* SaaS Owner Master Key, Auto-Suspend & Automatic Expiry Banner WhatsApp Config Card */}
        <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-3.5 sm:p-4 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0 mt-0.5">
              <Bell className="w-4 h-4" />
            </div>
            <div className="text-xs space-y-1">
              <div className="font-extrabold text-teal-300 flex items-center gap-2 flex-wrap">
                <span>🔔 Avisos de Corte y 🤖 Suspensión Automática por Mora</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                    isAutoSuspendEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {isAutoSuspendEnabled
                    ? `Auto-Corte Activo (${gracePeriodDays}d gracia)`
                    : 'Auto-Corte Manual'}
                </span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Avisa en la tienda <strong className="text-amber-300">{warningDaysThreshold} días antes</strong> del corte con tus cuentas bancarias y WhatsApp (<strong className="text-emerald-300">{saasGlobalConfig?.saasAdminPhone || 'Configura tu número →'}</strong>). Si no pagan tras <strong className="text-rose-300">{gracePeriodDays} días de gracia</strong>, el sistema bloquea el acceso automáticamente.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* SaaS Admin Official Domain, WhatsApp, Warning Days & Grace Days Config */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 text-[11px]">
              <div className="text-slate-400 font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                <Globe className="w-3 h-3 text-teal-400" />
                <span>Dominio Oficial, WhatsApp Cobros y Auto-Corte:</span>
              </div>
              {!isEditingSaaSContact ? (
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(baseUrl);
                        showToast(`Dominio oficial copiado: ${baseUrl}`, 'success');
                      } catch {}
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 font-mono font-black text-xs text-teal-300 cursor-pointer"
                    title="Clic para copiar el enlace de tu dominio oficial"
                  >
                    <span>{baseUrl.replace(/^https?:\/\//, '')}</span>
                    <Copy className="w-3 h-3" />
                  </button>
                  <span className="text-slate-500">•</span>
                  <span className="font-mono font-black text-xs text-emerald-400">
                    {saasGlobalConfig?.saasAdminPhone
                      ? `+${saasGlobalConfig.saasAdminPhone}`
                      : 'Sin WhatsApp'}
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="font-bold text-amber-300">
                    Aviso: {warningDaysThreshold}d
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="font-bold text-rose-300">
                    Gracia: {gracePeriodDays}d
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTempCustomDomain(saasGlobalConfig?.customDomain || OFFICIAL_SAAS_DOMAIN);
                      setTempSaaSPhone(saasGlobalConfig?.saasAdminPhone || '');
                      setTempWarningDays(String(saasGlobalConfig?.expiryWarningDays || 5));
                      setTempAutoSuspend(saasGlobalConfig?.autoSuspendOverdue !== false);
                      setTempGraceDays(String(saasGlobalConfig?.gracePeriodDays ?? 3));
                      setIsEditingSaaSContact(true);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                  >
                    Configurar
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <input
                    type="text"
                    value={tempCustomDomain}
                    onChange={(e) => setTempCustomDomain(e.target.value)}
                    placeholder="https://miapphn.online"
                    className="w-40 px-2 py-1 rounded bg-slate-900 border border-teal-600/60 text-xs font-mono font-bold text-teal-300"
                    title="Dominio web oficial de tu plataforma SaaS"
                  />
                  <input
                    type="text"
                    value={tempSaaSPhone}
                    onChange={(e) => setTempSaaSPhone(e.target.value)}
                    placeholder="Ej. 50499887766"
                    className="w-28 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-white"
                    title="Tu número de WhatsApp con código de país (ej. 504...)"
                  />
                  <div className="flex items-center gap-1" title="Días antes del corte para mostrar aviso">
                    <span className="text-[10px] text-slate-400">Aviso:</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={tempWarningDays}
                      onChange={(e) => setTempWarningDays(e.target.value)}
                      className="w-12 px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-bold text-amber-300 text-center"
                    />
                  </div>
                  <div className="flex items-center gap-1" title="Días de gracia después de vencer antes de auto-suspender">
                    <span className="text-[10px] text-slate-400">Gracia:</span>
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={tempGraceDays}
                      onChange={(e) => setTempGraceDays(e.target.value)}
                      className="w-12 px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-bold text-rose-300 text-center"
                    />
                  </div>
                  <label className="flex items-center gap-1 text-[10px] font-bold text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tempAutoSuspend}
                      onChange={(e) => setTempAutoSuspend(e.target.checked)}
                      className="rounded"
                    />
                    <span>Auto-Corte</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveSaaSContactConfig}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white cursor-pointer"
                  >
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingSaaSContact(false)}
                    className="px-2 py-1 rounded bg-slate-800 text-[10px] text-slate-400 cursor-pointer"
                  >
                    X
                  </button>
                </div>
              )}
            </div>

            {/* Master Key & Dedicated SaaS Portal Link Config */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 text-[11px]">
              <div className="text-slate-400 font-semibold uppercase tracking-wider text-[10px] flex items-center justify-between gap-2">
                <span>Clave Maestra y Link Exclusivo SaaS:</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(saasConsoleLoginUrl);
                      showToast(`Link exclusivo de tu Consola SaaS copiado: ${saasConsoleLoginUrl}`, 'success');
                    } catch {}
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-[10px] font-bold text-teal-300 cursor-pointer"
                  title="Copiar enlace directo al login privado del Administrador SaaS (?saas=1)"
                >
                  <Copy className="w-2.5 h-2.5" />
                  <span>Link SaaS</span>
                </button>
              </div>
              {!isEditingMasterKey ? (
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1 font-mono font-black text-xs text-emerald-400 tracking-wide">
                    <Lock className="w-3 h-3" />
                    Cifrada (scrypt)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTempMasterKey('');
                      setIsEditingMasterKey(true);
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 mt-1">
                  <input
                    type="password"
                    value={tempMasterKey}
                    disabled={isUpdatingMasterKey}
                    onChange={(e) => setTempMasterKey(e.target.value)}
                    placeholder="Nueva clave"
                    className="w-28 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-white"
                  />
                  <button
                    type="button"
                    disabled={isUpdatingMasterKey}
                    onClick={handleSaveMasterKey}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white cursor-pointer disabled:opacity-60"
                  >
                    {isUpdatingMasterKey ? '...' : 'Guardar'}
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingMasterKey}
                    onClick={() => setIsEditingMasterKey(false)}
                    className="px-2 py-1 rounded bg-slate-800 text-[10px] text-slate-400 cursor-pointer"
                  >
                    X
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Compact Metrics Strip */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs px-4 py-3 grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 gap-3 sm:gap-0 tabular-nums">
          <div className="flex items-center gap-3 sm:pr-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Empresas
              </div>
              <div className="text-sm sm:text-base font-black text-slate-900">
                {stats.total} Clientes
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 sm:pt-0 sm:px-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Clientes Activos
              </div>
              <div className="text-sm sm:text-base font-black text-emerald-700">
                {stats.active} Activos
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 lg:pt-0 sm:px-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Próximos a Vencer (≤{warningDaysThreshold}d)
              </div>
              <div className="text-sm sm:text-base font-black text-amber-600">
                {stats.expiringSoon} Por Vencer
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 lg:pt-0 sm:px-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                En Mora / Bloqueados
              </div>
              <div className="text-sm sm:text-base font-black text-rose-600">
                {stats.suspended} en Mora
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 lg:pt-0 sm:pl-3 col-span-2 lg:col-span-1">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Mensualidad Activa (MRR)
              </div>
              <div className="text-sm sm:text-base font-black text-teal-700">
                L. {stats.monthlyRevenue.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200/80 p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shadow-2xs">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar cliente por nombre de negocio, código, propietario o teléfono..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70 overflow-x-auto">
            {(['all', 'active', 'expiring', 'suspended'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {st === 'all'
                  ? `Todos (${stats.total})`
                  : st === 'active'
                  ? `Al Día (${stats.active})`
                  : st === 'expiring'
                  ? `Por Vencer (${stats.expiringSoon})`
                  : `En Mora (${stats.suspended})`}
              </button>
            ))}
          </div>
        </div>

        {/* Client Companies List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pb-8">
          {filteredCompanies.map((comp) => {
            const isPassVisible = !!visiblePasswords[comp.slug];
            const loginUrl = getCompanyLoginUrl(comp.slug);
            const daysUntilBilling = getDaysUntilBilling(comp.nextBillingDate);
            const isPastGraceAutoSuspended =
              isAutoSuspendEnabled &&
              comp.autoSuspend !== false &&
              comp.slug !== 'gosen' &&
              comp.plan !== 'vitalicio' &&
              daysUntilBilling !== null &&
              daysUntilBilling < -gracePeriodDays;
            const isSuspended = comp.status === 'suspended' || isPastGraceAutoSuspended;
            const isToggling = togglingSlug === comp.slug;
            const isExpiringSoon =
              !isSuspended &&
              daysUntilBilling !== null &&
              daysUntilBilling <= warningDaysThreshold;
            const paymentCount = Array.isArray(comp.paymentHistory)
              ? comp.paymentHistory.length
              : 0;

            const tenantMetrics: TenantUsageMetrics = usageMetricsMap[
              normalizeCompanySlug(comp.slug)
            ] || {
              companySlug: comp.slug,
              productCount: 0,
              userCount: 0,
              monthlySalesCount: 0,
              monthlySalesTotal: 0,
              totalSalesCount: 0,
              lastSaleTimestamp: null,
            };

            const prodLimit = Number(comp.maxProducts) || 0;
            const prodPercent =
              prodLimit > 0 ? Math.min(100, Math.round((tenantMetrics.productCount / prodLimit) * 100)) : 0;

            return (
              <div
                key={comp.slug}
                className={`bg-white rounded-2xl border transition-all p-4 flex flex-col justify-between gap-3.5 shadow-xs ${
                  isSuspended
                    ? 'border-rose-300 bg-rose-50/30 ring-1 ring-rose-500/20'
                    : isExpiringSoon
                    ? 'border-amber-300 bg-amber-50/20 ring-1 ring-amber-500/20'
                    : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                {/* Top Row: Business Info + Status Badges */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                      {comp.logoUrl ? (
                        <img
                          src={comp.logoUrl}
                          alt={comp.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Building2 className="w-5 h-5 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-black text-slate-900 text-sm sm:text-base truncate">
                          {comp.name}
                        </h3>
                        {comp.slug === 'gosen' && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Tienda Gosén
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          Código: {comp.slug}
                        </span>
                        <span>&bull;</span>
                        <span className="truncate">{comp.ownerName || 'Sin propietario'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider shrink-0 flex items-center gap-1 border ${
                      !isSuspended
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-rose-100 text-rose-800 border-rose-300'
                    }`}
                  >
                    {!isSuspended ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Activo (Al Día)
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3 h-3 text-rose-600" />{' '}
                        {isPastGraceAutoSuspended && comp.status !== 'suspended'
                          ? 'AUTO-BLOQUEADO MORA'
                          : 'EN MORA (Bloqueado)'}
                      </>
                    )}
                  </span>
                </div>

                {/* Mora Alert Banner if Suspended */}
                {isSuspended && (
                  <div className="p-2.5 rounded-xl bg-rose-100/80 border border-rose-200 flex items-center justify-between gap-2 text-xs text-rose-900">
                    <div className="flex items-center gap-2 min-w-0">
                      <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="font-bold truncate">
                        {comp.moraReason ||
                          (isPastGraceAutoSuspended
                            ? `Auto-suspendido tras vencer período de gracia (${gracePeriodDays}d)`
                            : 'Acceso bloqueado por mora / falta de pago')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSendMoraNoticeWhatsApp(comp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      title="Enviar aviso de suspensión por mora + tus cuentas bancarias al WhatsApp del cliente"
                    >
                      <WhatsAppIcon className="w-3 h-3" />
                      <span>Aviso Mora</span>
                    </button>
                  </div>
                )}

                {/* Upcoming Expiry Alert Strip */}
                {isExpiringSoon && daysUntilBilling !== null && (
                  <div className="p-2.5 rounded-xl bg-amber-100/80 border border-amber-300 flex items-center justify-between gap-2 text-xs text-amber-950">
                    <div className="flex items-center gap-2 min-w-0">
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="font-bold truncate">
                        {daysUntilBilling < 0
                          ? `Venció hace ${Math.abs(daysUntilBilling)}d (En días de gracia: quedan ${Math.max(
                              0,
                              gracePeriodDays - Math.abs(daysUntilBilling)
                            )}d)`
                          : daysUntilBilling === 0
                          ? `¡Vence HOY! (${formatShortDateEs(comp.nextBillingDate)})`
                          : `Suscripción vence en ${daysUntilBilling} ${daysUntilBilling === 1 ? 'día' : 'días'} (${formatShortDateEs(comp.nextBillingDate)})`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSendExpiryReminderWhatsApp(comp, daysUntilBilling)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      title="Enviar recordatorio de pago + cuentas bancarias por WhatsApp"
                    >
                      <WhatsAppIcon className="w-3 h-3" />
                      <span>Recordar Pago</span>
                    </button>
                  </div>
                )}

                {/* #3 LIVE CLIENT HEALTH & CONSUMPTION MONITOR STRIP */}
                <div className="p-2.5 rounded-xl bg-slate-900 text-white border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-extrabold text-teal-300 flex items-center gap-1 uppercase tracking-wider text-[10px]">
                      <Activity className="w-3.5 h-3.5 text-teal-400" />
                      Salud y Consumo en Vivo
                    </span>
                    <span className="text-[10px] text-slate-300 font-semibold">
                      Últ. venta:{' '}
                      <strong className="text-emerald-300">
                        {formatRelativeActivityEs(tenantMetrics.lastSaleTimestamp)}
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                    <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400 font-semibold">Inventario</div>
                      <div className="font-black text-white mt-0.5">
                        {tenantMetrics.productCount}
                        <span className="text-[10px] text-slate-400 font-normal">
                          /{prodLimit > 0 ? prodLimit : '∞'}
                        </span>
                      </div>
                      {prodLimit > 0 && (
                        <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full ${
                              prodPercent >= 90
                                ? 'bg-rose-500'
                                : prodPercent >= 75
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                            }`}
                            style={{ width: `${prodPercent}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400 font-semibold">Colaboradores</div>
                      <div className="font-black text-white mt-0.5">
                        {tenantMetrics.userCount}
                        <span className="text-[10px] text-slate-400 font-normal">
                          /{comp.maxUsers && comp.maxUsers > 0 ? comp.maxUsers : '∞'}
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/90 p-2 rounded-lg border border-slate-800">
                      <div className="text-[10px] text-slate-400 font-semibold">Ventas del Mes</div>
                      <div className="font-black text-emerald-400 mt-0.5 truncate">
                        {tenantMetrics.monthlySalesCount} (L.{' '}
                        {Math.round(tenantMetrics.monthlySalesTotal).toLocaleString('es-HN')})
                      </div>
                    </div>
                  </div>
                </div>

                {/* Middle Row: Credentials & Subscription Details */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs tabular-nums">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Clave Admin Tienda
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono font-extrabold text-slate-800">
                        {isMaskedOrHashedPassword(comp.adminPassword)
                          ? '🔒 Cifrada'
                          : isPassVisible
                          ? comp.adminPassword
                          : '••••••••'}
                      </span>
                      {!isMaskedOrHashedPassword(comp.adminPassword) && (
                        <button
                          type="button"
                          onClick={() => togglePasswordVisibility(comp.slug)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          title={isPassVisible ? 'Ocultar clave' : 'Ver clave'}
                        >
                          {isPassVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Plan / Cuota
                    </span>
                    <div className="font-extrabold text-slate-800 mt-0.5 capitalize">
                      {comp.plan} • L. {Number(comp.price || 0).toLocaleString('es-HN')}
                    </div>
                  </div>

                  <div className="col-span-2 sm:col-span-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Próximo Corte
                    </span>
                    <div className="font-bold text-slate-800 mt-0.5 truncate">
                      {comp.nextBillingDate
                        ? formatShortDateEs(comp.nextBillingDate)
                        : comp.plan === 'vitalicio'
                        ? 'Vitalicio'
                        : 'Sin fecha'}
                    </div>
                  </div>
                </div>

                {/* Enabled Modules, Plan Limits & Quick Tools Strip */}
                <div className="p-2.5 rounded-xl bg-teal-50/50 border border-teal-200/70 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-teal-900 bg-white px-2 py-0.5 rounded-md border border-teal-200">
                      <Sliders className="w-3 h-3 text-teal-600" />
                      <span>
                        {Array.isArray(comp.allowedModules) && comp.allowedModules.length > 0
                          ? `${comp.allowedModules.length}/${ALL_COMPANY_MODULES.length} mód.`
                          : `${ALL_COMPANY_MODULES.length}/${ALL_COMPANY_MODULES.length} mód.`}
                      </span>
                    </span>

                    {(comp.enableDeliveryDvolada ?? comp.slug === 'gosen') && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-orange-100 text-orange-800 border border-orange-200 inline-flex items-center gap-1">
                        <Truck className="w-3 h-3" /> D&apos;VOLADA
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => handleQuickToggleOnlineSalesForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        comp.enableOnlineSales !== false &&
                        (!Array.isArray(comp.allowedModules) ||
                          comp.allowedModules.length === 0 ||
                          comp.allowedModules.includes('online-sales'))
                          ? 'bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar con 1 clic el panel de Ventas Online / Live (TikTok, Redes Sociales y Guías) para este cliente"
                    >
                      <Video className="w-3 h-3" />
                      <span>
                        {comp.enableOnlineSales !== false &&
                        (!Array.isArray(comp.allowedModules) ||
                          comp.allowedModules.length === 0 ||
                          comp.allowedModules.includes('online-sales'))
                          ? 'Ventas Online / Live: ON'
                          : 'Ventas Online / Live: OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggleRechargesForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        comp.enableRechargesModule !== false &&
                        resolveCompanyAllowedModules(comp.allowedModules, {
                          enableOnlineSales: comp.enableOnlineSales,
                          enableRestaurantModule: comp.enableRestaurantModule,
                          enableRechargesModule: comp.enableRechargesModule,
                        }).includes('recharges')
                          ? 'bg-sky-100 text-[#00377B] border-sky-300 hover:bg-sky-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar con 1 clic el módulo de Recargas Tigo y Claro para este cliente"
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>
                        {comp.enableRechargesModule !== false &&
                        resolveCompanyAllowedModules(comp.allowedModules, {
                          enableOnlineSales: comp.enableOnlineSales,
                          enableRestaurantModule: comp.enableRestaurantModule,
                          enableRechargesModule: comp.enableRechargesModule,
                        }).includes('recharges')
                          ? 'Recargas Tigo/Claro: ON'
                          : 'Recargas Tigo/Claro: OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggleCreditContractForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        isStoreCreditContractEnabled(undefined, comp)
                          ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar con 1 clic el Contrato de Crédito con Reserva de Dominio para este cliente"
                    >
                      <ScrollText className="w-3 h-3" />
                      <span>
                        {isStoreCreditContractEnabled(undefined, comp)
                          ? 'Contrato Crédito: ON'
                          : 'Contrato Crédito: OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggleDigitalSignatureForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        isStoreDigitalSignatureEnabled(undefined, comp)
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar con 1 clic la Firma Digital en Pantalla en los Contratos de Crédito para este cliente"
                    >
                      <PenTool className="w-3 h-3" />
                      <span>
                        {isStoreDigitalSignatureEnabled(undefined, comp)
                          ? 'Firma Digital Pantalla: ON'
                          : 'Firma Digital Pantalla: OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggleWarrantyForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        isStoreWarrantyModuleEnabled(undefined, comp)
                          ? 'bg-teal-100 text-teal-900 border-teal-300 hover:bg-teal-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar con 1 clic el módulo de Garantías por Código y Consultar Garantía para esta tienda"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>
                        {isStoreWarrantyModuleEnabled(undefined, comp)
                          ? 'Garantías / Códigos: ON'
                          : 'Garantías / Códigos: OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggleCreditCalculatorForClient(comp)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                        isStoreCreditCalculatorEnabled(undefined, comp)
                          ? 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200'
                          : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                      }`}
                      title="Activar o desactivar la Calculadora de Crédito, Ganancias y Pase a POS en Verificador de Precios (artículos >= L. 4,000)"
                    >
                      <Calculator className="w-3 h-3" />
                      <span>
                        {isStoreCreditCalculatorEnabled(undefined, comp)
                          ? 'Calc. Crédito ≥4k: ON'
                          : 'Calc. Crédito ≥4k: OFF'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openPaymentModal(comp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] transition-colors cursor-pointer shadow-2xs"
                      title="Registrar pago de suscripción y generar recibo en PDF o WhatsApp"
                    >
                      <Receipt className="w-3 h-3" />
                      <span>Pagos ({paymentCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openPermissionsModal(comp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-[11px] transition-colors cursor-pointer shadow-2xs"
                      title="Configurar funciones habilitadas y paquetes de plan"
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Plan / Límites</span>
                    </button>

                    {comp.slug !== 'gosen' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCloneTargetCompany(comp);
                          setCloneMode('template');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold text-[11px] transition-colors cursor-pointer"
                        title="Cargar plantilla de rubro o clonar artículos de otra tienda"
                      >
                        <Layers className="w-3 h-3 text-indigo-600" />
                        <span>Plantilla / Clonar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setContractModalCompany(comp);
                        setShowContractModal(true);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-extrabold text-[11px] transition-colors cursor-pointer shadow-2xs ${
                        comp.contractData?.status === 'signed'
                          ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-950 border border-emerald-300'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300'
                      }`}
                      title="Generar, editar, imprimir en Carta o enviar Contrato de Uso de la App a este cliente"
                    >
                      <FileText className="w-3 h-3 text-emerald-700" />
                      <span>
                        {comp.contractData?.status === 'signed'
                          ? 'Contrato ✓'
                          : 'Contrato'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setKeysDossierCompany(comp);
                        setShowKeysDossierModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] transition-colors cursor-pointer shadow-2xs"
                      title="Abrir Kit de Entrega de Llaves, Credenciales, Usuarios, Bodegas y Documentos del Cliente (PDF / Imprimir / WhatsApp)"
                    >
                      <Key className="w-3 h-3 text-slate-950" />
                      <span>Llaves / Accesos</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBackupCompany(comp)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-[11px] transition-colors cursor-pointer"
                      title="Descargar copia de seguridad completa (JSON o Excel CSV) de esta tienda"
                    >
                      <Database className="w-3 h-3 text-teal-300" />
                      <span>Respaldo</span>
                    </button>
                  </div>
                </div>

                {/* Client Access Link Strip */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/80 text-xs">
                  <div className="truncate font-mono text-[11px] text-slate-600">
                    {loginUrl}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyAccessLink(comp)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 font-bold text-[11px] transition-colors cursor-pointer"
                      title="Copiar link de acceso del cliente"
                    >
                      {copiedSlug === comp.slug ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copiar Link</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSendCredentialsWhatsApp(comp)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
                      title="Enviar link y accesos por WhatsApp al cliente"
                    >
                      <WhatsAppIcon className="w-3 h-3" />
                      <span className="hidden sm:inline">Enviar Accesos</span>
                    </button>
                  </div>
                </div>

                {/* Bottom Action Bar — 1-Click Disable for Mora on EVERY Client */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openEditModal(comp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    {/* 1-Click Mora Toggle Button */}
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => handleToggleMoraStatus(comp)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold text-xs transition-all cursor-pointer ${
                        comp.status !== 'suspended'
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                      }`}
                      title={
                        comp.status !== 'suspended'
                          ? 'Bloquear el acceso a la aplicación para este cliente por mora / falta de pago'
                          : 'Reactivar el acceso a la aplicación para este cliente'
                      }
                    >
                      {comp.status !== 'suspended' ? (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>{isToggling ? 'Aplicando...' : 'Deshabilitar por Mora'}</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{isToggling ? 'Reactivando...' : 'Reactivar Servicio'}</span>
                        </>
                      )}
                    </button>

                    {comp.slug !== 'gosen' && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSlug(comp.slug)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Eliminar registro de cliente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Inspect / Open Client Store Button */}
                  <button
                    type="button"
                    onClick={() => onSwitchCompany(comp.slug)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs shadow-2xs active:scale-95 transition-all cursor-pointer"
                    title="Abrir vista previa del sistema de este cliente"
                  >
                    <span>Ver Tienda</span>
                    <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* #4 SAAS OWNER BANK ACCOUNTS MODAL (Mis Cuentas de Cobro) */}
      {showBankAccountsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Mis Cuentas Bancarias para Cobros de Suscripción SaaS
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Estas cuentas aparecerán automáticamente a tus clientes cuando estén por vencer o suspendidos por mora para que te transfieran rápido.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBankAccountsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              <form
                onSubmit={handleAddBankAccount}
                className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3"
              >
                <div className="text-xs font-black uppercase tracking-wide text-emerald-950 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <span>Agregar Cuenta Bancaria o Billetera Móvil</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Banco / Entidad *
                    </label>
                    <input
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Ej. BAC Credomatic, Banco Atlántida, Ficohsa, Tigo Money"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      N° de Cuenta / Teléfono *
                    </label>
                    <input
                      type="text"
                      required
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Ej. 745892104"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-xs font-black text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Tipo de Cuenta
                    </label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="Ahorro Lempiras">Ahorro Lempiras</option>
                      <option value="Cheques Lempiras">Cheques Lempiras</option>
                      <option value="Billetera Móvil">Billetera Móvil (Tigo/Tengo)</option>
                      <option value="Dólares">Cuenta en Dólares</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Nombre del Titular *
                    </label>
                    <input
                      type="text"
                      required
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      placeholder="Ej. Luis Enamorado"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      DNI / RTN (Opcional)
                    </label>
                    <input
                      type="text"
                      value={identidadOrRtn}
                      onChange={(e) => setIdentidadOrRtn(e.target.value)}
                      placeholder="Ej. 0501-1990-12345"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingBank}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
                  >
                    {isSavingBank ? 'Guardando...' : 'Agregar Cuenta de Cobro'}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Cuentas Registradas ({(saasGlobalConfig?.bankAccounts || []).length})
                </div>
                {!saasGlobalConfig?.bankAccounts || saasGlobalConfig.bankAccounts.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                    Aún no has agregado cuentas bancarias. Agrégalas arriba para que tus clientes las vean al renovar.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {saasGlobalConfig.bankAccounts.map((b) => (
                      <div
                        key={b.id}
                        className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-slate-900 text-sm">{b.bankName}</span>
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              {b.accountType}
                            </span>
                          </div>
                          <div className="font-mono font-black text-emerald-700 text-sm mt-0.5">
                            N° {b.accountNumber}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Titular: <strong>{b.holderName}</strong>
                            {b.identidadOrRtn ? ` • ID/RTN: ${b.identidadOrRtn}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteBankAccount(b.id)}
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Eliminar cuenta"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #7 SAAS OWNER FINANCIAL DASHBOARD MODAL (Mis Finanzas SaaS) */}
      {showSaaSFinancesModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Reporte Financiero del Propietario SaaS (Tus Ingresos por Suscripciones)
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Resumen ejecutivo de tus cobros mensuales, proyección anual, cartera por cobrar y evolución de ingresos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSaaSFinancesModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
              {/* Top Financial KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-800">
                    Ingreso Mensual Activo (MRR)
                  </div>
                  <div className="text-xl font-black text-emerald-900 mt-1">
                    L. {stats.monthlyRevenue.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Proyección Anual: L. {(stats.monthlyRevenue * 12).toLocaleString('es-HN')}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200">
                  <div className="text-[10px] font-extrabold uppercase text-indigo-800">
                    Cobrado en Este Mes
                  </div>
                  <div className="text-xl font-black text-indigo-900 mt-1">
                    L. {stats.collectedThisMonth.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-indigo-700 mt-0.5">
                    Según recibos emitidos este mes
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                  <div className="text-[10px] font-extrabold uppercase text-amber-900">
                    Total Histórico Recaudado
                  </div>
                  <div className="text-xl font-black text-amber-950 mt-1">
                    L. {stats.totalHistoricalCollected.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-amber-800 mt-0.5">
                    {allPaymentsList.length} recibos registrados
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200">
                  <div className="text-[10px] font-extrabold uppercase text-rose-800">
                    Cartera Retenida en Mora
                  </div>
                  <div className="text-xl font-black text-rose-900 mt-1">
                    L. {stats.atRiskMoraAmount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-rose-700 mt-0.5">
                    {stats.suspended} cliente(s) suspendido(s)
                  </div>
                </div>
              </div>

              {/* 6-Month Bar Chart */}
              <div className="p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-teal-300">
                    📊 Evolución de Cobros SaaS (Últimos 6 Meses)
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2.5 pt-2 items-end h-36">
                  {stats.monthlyBreakdown.map((m) => {
                    const maxVal = Math.max(
                      1,
                      ...stats.monthlyBreakdown.map((item) => item.total)
                    );
                    const heightPct = Math.max(8, Math.round((m.total / maxVal) * 100));
                    return (
                      <div key={m.label} className="flex flex-col items-center gap-1.5 h-full justify-end">
                        <div className="text-[10px] font-bold text-emerald-300 tabular-nums">
                          L.{Math.round(m.total).toLocaleString('es-HN')}
                        </div>
                        <div className="w-full bg-slate-800 rounded-t-lg flex items-end h-20 overflow-hidden">
                          <div
                            className="w-full bg-gradient-to-t from-teal-600 to-emerald-400 rounded-t-lg transition-all"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <div className="text-[10px] font-bold text-slate-400">{m.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Upcoming Renewals Agenda */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <span>Agenda de Próximos Cortes y Renovaciones</span>
                </div>
                <div className="space-y-2">
                  {companies
                    .filter((c) => c.slug !== 'gosen' && c.plan !== 'vitalicio')
                    .sort((a, b) => {
                      const da = getDaysUntilBilling(a.nextBillingDate) ?? 999;
                      const db = getDaysUntilBilling(b.nextBillingDate) ?? 999;
                      return da - db;
                    })
                    .map((c) => {
                      const d = getDaysUntilBilling(c.nextBillingDate);
                      return (
                        <div
                          key={c.slug}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-black text-slate-900">
                              {c.name}{' '}
                              <span className="font-mono text-slate-500 text-[11px]">
                                ({c.slug})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Corte: <strong>{formatShortDateEs(c.nextBillingDate)}</strong> •{' '}
                              {d === null
                                ? 'Sin fecha'
                                : d < 0
                                ? `Vencido hace ${Math.abs(d)} días`
                                : d === 0
                                ? 'Vence HOY'
                                : `En ${d} días`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-slate-900">
                              L. {Number(c.price || 0).toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSendExpiryReminderWhatsApp(c, d ?? 0)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>Cobrar WhatsApp</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowSaaSFinancesModal(false);
                                openPaymentModal(c);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              Registrar Pago
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #5 CLONE CATALOG / LOAD INDUSTRY STARTER TEMPLATE MODAL */}
      {cloneTargetCompany && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Clonador y Plantillas Iniciales — {cloneTargetCompany.name}
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Entrega la tienda lista para operar cargando un catálogo base por rubro o clonando productos de otra tienda.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCloneTargetCompany(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setCloneMode('template')}
                  className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                    cloneMode === 'template'
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  📦 Plantilla por Rubro
                </button>
                <button
                  type="button"
                  onClick={() => setCloneMode('existing')}
                  className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-all ${
                    cloneMode === 'existing'
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  🧬 Clonar de Otra Tienda
                </button>
              </div>

              {cloneMode === 'template' ? (
                <div className="space-y-2.5">
                  <label className="block text-xs font-extrabold text-slate-700">
                    Selecciona el giro comercial para cargar categorías y productos ejemplo:
                  </label>
                  {(
                    Object.keys(STARTER_INDUSTRY_TEMPLATES) as Array<
                      keyof typeof STARTER_INDUSTRY_TEMPLATES
                    >
                  ).map((key) => {
                    const tpl = STARTER_INDUSTRY_TEMPLATES[key];
                    const selected = selectedTemplateKey === key;
                    return (
                      <label
                        key={key}
                        className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                          selected
                            ? 'bg-indigo-50/70 border-indigo-400 text-indigo-950'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="starterTpl"
                          checked={selected}
                          onChange={() => setSelectedTemplateKey(key)}
                          className="mt-1"
                        />
                        <div className="text-xs">
                          <div className="font-black">{tpl.label}</div>
                          <div className="text-slate-500 text-[11px]">{tpl.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      Tienda de Origen (de donde se copiarán los productos):
                    </label>
                    <select
                      value={sourceCompanySlug}
                      onChange={(e) => setSourceCompanySlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900"
                    >
                      {companies
                        .filter((c) => c.slug !== cloneTargetCompany.slug)
                        .map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.name} (Código: {c.slug})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cloneIncludePrices}
                        onChange={(e) => setCloneIncludePrices(e.target.checked)}
                      />
                      <span>Conservar precios y costos de los artículos</span>
                    </label>
                    <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cloneIncludeStock}
                        onChange={(e) => setCloneIncludeStock(e.target.checked)}
                      />
                      <span>Copiar también las cantidades en stock (Si se desmarca, inician en 0)</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCloneTargetCompany(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isCloningCatalog}
                  onClick={handleExecuteCloneOrTemplate}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs cursor-pointer disabled:opacity-50"
                >
                  {isCloningCatalog
                    ? 'Cargando catálogo...'
                    : cloneMode === 'template'
                    ? 'Cargar Plantilla Ahora'
                    : 'Clonar Catálogo Ahora'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* #6 CLIENT FULL BACKUP / EXPORT MODAL */}
      {backupCompany && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm">
                    Respaldo Completo — {backupCompany.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Descarga toda la información de la empresa <code className="font-mono font-bold">{backupCompany.slug}</code>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBackupCompany(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isExportingBackup}
                onClick={() => handleDownloadClientBackupCSV(backupCompany)}
                className="w-full p-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-between cursor-pointer shadow-xs"
              >
                <span className="flex items-center gap-2">
                  <Download className="w-4 h-4" />
                  <span>Descargar Inventario + Ventas en Excel (CSV)</span>
                </span>
                <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded">Recomendado</span>
              </button>

              <button
                type="button"
                disabled={isExportingBackup}
                onClick={() => handleDownloadClientBackupJSON(backupCompany)}
                className="w-full p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-teal-400" />
                  <span>Descargar Copia de Seguridad Total (JSON)</span>
                </span>
                <span className="text-[10px] bg-white/15 px-2 py-0.5 rounded">Base Completa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Permissions & Plan Limits Modal */}
      {permissionsCompany && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Permisos y Límites de Plan — {permissionsCompany.name}
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Define cuántos productos/colaboradores puede registrar y qué funciones verá en su tienda.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPermissionsCompany(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Plan Limits Section (Max Products & Max Users) */}
              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200/80 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-indigo-950 flex items-center gap-1.5 uppercase tracking-wide">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <span>Paquetes Rápidos y Límites por Plan</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Usa <strong>0</strong> para ilimitado. Cuando el cliente llegue al tope, el sistema le pedirá subir de plan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SAAS_PLAN_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPermMaxProducts(String(preset.maxProducts));
                          setPermMaxUsers(String(preset.maxUsers));
                          setPermModules([...preset.modules]);
                          setPermDeliveryDvolada(preset.enableDvolada);
                          setPermCreditContract(preset.enableCreditContract);
                          setPermDigitalSignature(preset.enableDigitalSignature);
                          setPermWarrantyModule(preset.enableWarrantyModule);
                          setPermCreditCalculator(preset.enableCreditCalculator);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-[11px] font-extrabold cursor-pointer"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="bg-white p-3 rounded-xl border border-indigo-200">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Máximo de Productos en Inventario (0 = Ilimitado)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={permMaxProducts}
                        onChange={(e) => setPermMaxProducts(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-black text-slate-900"
                      />
                      <span className="text-xs font-bold text-indigo-700 whitespace-nowrap">
                        {Number(permMaxProducts) > 0 ? `Tope: ${permMaxProducts}` : '♾️ Ilimitado'}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-indigo-200">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Máximo de Colaboradores / Cajeros (0 = Ilimitado)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={permMaxUsers}
                        onChange={(e) => setPermMaxUsers(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-black text-slate-900"
                      />
                      <span className="text-xs font-bold text-indigo-700 whitespace-nowrap">
                        {Number(permMaxUsers) > 0 ? `Tope: ${permMaxUsers}` : '♾️ Ilimitado'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Module Checkboxes Grid */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Módulos Habilitados ({permModules.length} de {ALL_COMPANY_MODULES.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPermModules([...ALL_COMPANY_MODULES])}
                      className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Marcar Todos
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPermModules(['dashboard', 'sales', 'inventory', 'price-checker', 'settings'])
                      }
                      className="text-[11px] font-bold text-slate-600 hover:underline cursor-pointer"
                    >
                      Solo Básico POS
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SAAS_MODULE_OPTIONS.map((mod) => {
                    const Icon = mod.icon;
                    const isChecked = permModules.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 select-none ${
                          isChecked
                            ? 'bg-emerald-50/70 border-emerald-400 text-slate-900 shadow-2xs'
                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleQuickPermModule(mod.id)}
                          className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 font-extrabold text-xs">
                            <Icon className={`w-3.5 h-3.5 ${isChecked ? 'text-emerald-600' : 'text-slate-400'}`} />
                            <span className="truncate">{mod.label}</span>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{mod.desc}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Special Integration Toggle: Ventas Online / Live (TikTok & Redes Sociales) */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
                  Funciones Especiales de Ventas Online y Catálogo
                </span>
                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permModules.includes('online-sales')
                      ? 'bg-rose-50/80 border-rose-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permModules.includes('online-sales')
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Video className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Panel de Ventas Online / Live (TikTok, Redes Sociales y Control de Guías)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Activa el módulo para registrar pedidos de TikTok Live/Redes, descontar de la bodega seleccionada, registrar clientes, destinos, costos de guías, gastos de pauta y ganancias netas.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permModules.includes('online-sales')}
                    onChange={() => handleToggleQuickPermModule('online-sales')}
                    className="rounded text-rose-600 focus:ring-rose-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permModules.includes('recharges')
                      ? 'bg-sky-50/80 border-sky-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permModules.includes('recharges')
                          ? 'bg-[#00377B] text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Módulo Recargas Tigo y Claro (Saldos, Ventas, Gastos y Ganancias)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Activa o desactiva el control de saldos electrónicos Tigo/Claro, ventas de recargas y paquetes, fiados, compras de saldo, gastos y ganancia neta para este cliente.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permModules.includes('recharges')}
                    onChange={() => handleToggleQuickPermModule('recharges')}
                    className="rounded text-[#00377B] focus:ring-[#00377B] w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permDeliveryDvolada
                      ? 'bg-orange-50/80 border-orange-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permDeliveryDvolada
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Integración de Tarifas y Envíos con Delivery D&apos;VOLADA
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Muestra el cotizador de envío a domicilio D&apos;VOLADA dentro del catálogo digital de esta tienda.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permDeliveryDvolada}
                    onChange={(e) => setPermDeliveryDvolada(e.target.checked)}
                    className="rounded text-orange-600 focus:ring-orange-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permCreditContract
                      ? 'bg-amber-50/80 border-amber-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permCreditContract
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <ScrollText className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Contrato de Crédito con Reserva de Dominio (Ventas al Crédito y Cuentas por Cobrar)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Habilita la generación automática del Contrato Legal de Arrendamiento con Reserva de Dominio y Precio al Crédito al facturar fiado.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permCreditContract}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPermCreditContract(checked);
                      if (checked && !permDigitalSignature) {
                        setPermDigitalSignature(true);
                      } else if (!checked) {
                        setPermDigitalSignature(false);
                      }
                    }}
                    className="rounded text-amber-600 focus:ring-amber-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permDigitalSignature && permCreditContract
                      ? 'bg-emerald-50/80 border-emerald-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permDigitalSignature && permCreditContract
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <PenTool className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Firma Digital en Pantalla (Cliente y Arrendador firman en el Celular, Tablet o PC)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Permite que el cliente firme directamente en la pantalla táctil y estampa su firma digital en el contrato impreso y PDF.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permDigitalSignature && permCreditContract}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPermDigitalSignature(checked);
                      if (checked) {
                        setPermCreditContract(true);
                      }
                    }}
                    className="rounded text-emerald-600 focus:ring-emerald-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permWarrantyModule
                      ? 'bg-teal-50/80 border-teal-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permWarrantyModule
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Módulo de Garantías por Artículo y Consulta de Garantía por Código
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Permite asignar códigos de garantía individuales a los artículos facturados, imprimir certificados de garantía y buscar de qué factura salió un artículo dañado.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permWarrantyModule}
                    onChange={(e) => setPermWarrantyModule(e.target.checked)}
                    className="rounded text-teal-600 focus:ring-teal-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 select-none ${
                    permCreditCalculator
                      ? 'bg-amber-50/90 border-amber-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        permCreditCalculator
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Calculator className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-black text-xs text-slate-900">
                        Calculadora de Crédito, Ganancias y Pase Directo a POS (Verificador ≥ L. 4,000)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Autoriza a esta tienda para usar la calculadora de precios al crédito y cuotas en artículos desde L. 4,000, calcular ganancia vs costo y enviar la cotización directo a POS. El Administrador de la tienda elegirá qué colaboradores pueden usarla.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={permCreditCalculator}
                    onChange={(e) => setPermCreditCalculator(e.target.checked)}
                    className="rounded text-amber-600 focus:ring-amber-500 w-5 h-5 cursor-pointer shrink-0"
                  />
                </label>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermissionsCompany(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingPerms}
                onClick={handleSaveQuickPermissions}
                className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {isSavingPerms ? 'Guardando...' : 'Guardar Permisos y Límites'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subscription Payment & Receipt Modal (Per Client) */}
      {paymentCompany && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Pagos y Recibos de Suscripción — {paymentCompany.name}
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Registra el pago mensual/anual, actualiza automáticamente su fecha de corte y genera su comprobante PDF o WhatsApp.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPaymentCompany(null);
                  setSelectedReceiptToView(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Record New Payment Form */}
              <form
                onSubmit={handleRecordSubscriptionPayment}
                className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wide text-emerald-950 flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    Registrar Nuevo Pago de Suscripción
                  </span>
                  {paymentCompany.status === 'suspended' && (
                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold border border-rose-200">
                      Al guardar se reactivará la tienda automáticamente
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Monto Pagado (L.) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Método de Pago
                    </label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="transferencia">Transferencia / Depósito</option>
                      <option value="efectivo">Efectivo</option>
                      <option value="tarjeta">Tarjeta</option>
                      <option value="otro">Otro</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Nueva Fecha de Corte *
                    </label>
                    <input
                      type="date"
                      value={payNewBillingDate}
                      onChange={(e) => setPayNewBillingDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-white text-xs font-black text-emerald-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Concepto / Mes Pagado
                    </label>
                    <input
                      type="text"
                      value={payPeriodLabel}
                      onChange={(e) => setPayPeriodLabel(e.target.value)}
                      placeholder="Ej. Mensualidad Noviembre 2026"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      N° Referencia / Comprobante Banco
                    </label>
                    <input
                      type="text"
                      value={payReference}
                      onChange={(e) => setPayReference(e.target.value)}
                      placeholder="Ej. BAC-983412"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-800"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={isRecordingPayment}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isRecordingPayment
                        ? 'Registrando...'
                        : 'Registrar Pago y Generar Comprobante'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Newly Generated or Selected Receipt Preview Box */}
              {selectedReceiptToView && selectedReceiptToView.company.slug === paymentCompany.slug && (
                <div className="p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-black uppercase">
                        Comprobante Listo • {selectedReceiptToView.payment.receiptNumber}
                      </span>
                      <h4 className="font-black text-sm text-white mt-1">
                        {selectedReceiptToView.payment.periodLabel} — L.{' '}
                        {selectedReceiptToView.payment.amount.toLocaleString('es-HN', {
                          minimumFractionDigits: 2,
                        })}
                      </h4>
                      <p className="text-xs text-slate-300">
                        Nueva fecha de corte actualizada:{' '}
                        <strong className="text-amber-300">
                          {formatShortDateEs(selectedReceiptToView.payment.newBillingDate)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadReceiptPDF(
                            selectedReceiptToView.payment,
                            selectedReceiptToView.company
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handlePrintReceiptPDF(
                            selectedReceiptToView.payment,
                            selectedReceiptToView.company
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-xs cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-700" />
                        <span>Imprimir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleSendPaymentReceiptWhatsApp(
                            selectedReceiptToView.payment,
                            selectedReceiptToView.company
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        <span>Enviar Recibo WhatsApp</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Client Payment History List */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Historial de Pagos de {paymentCompany.name} (
                  {(paymentCompany.paymentHistory || []).length})
                </div>

                {!paymentCompany.paymentHistory || paymentCompany.paymentHistory.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                    Aún no hay pagos registrados para este cliente.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {paymentCompany.paymentHistory.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                              {pay.receiptNumber}
                            </span>
                            <span className="font-extrabold text-slate-900">{pay.periodLabel}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Pagado el {pay.dateFormatted} • {pay.paymentMethod.toUpperCase()}
                            {pay.reference ? ` (${pay.reference})` : ''} • Nuevo corte:{' '}
                            <strong className="text-slate-700">
                              {formatShortDateEs(pay.newBillingDate)}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-black text-sm text-emerald-700 mr-1">
                            L. {pay.amount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDownloadReceiptPDF(pay, paymentCompany)}
                            className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer"
                            title="Descargar PDF directo"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintReceiptPDF(pay, paymentCompany)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="Imprimir en cualquier impresora"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendPaymentReceiptWhatsApp(pay, paymentCompany)}
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            title="Reenviar comprobante por WhatsApp"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global All-Clients Payment History Modal */}
      {showAllPaymentsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Historial General de Pagos y Recibos SaaS
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Total histórico recaudado:{' '}
                    <strong className="text-emerald-300">
                      L.{' '}
                      {stats.totalHistoricalCollected.toLocaleString('es-HN', {
                        minimumFractionDigits: 2,
                      })}
                    </strong>{' '}
                    ({allPaymentsList.length} recibos emitidos)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllPaymentsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 max-h-[75vh] overflow-y-auto space-y-2.5">
              {allPaymentsList.length === 0 ? (
                <div className="p-10 text-center text-slate-500 text-xs">
                  Aún no se han registrado pagos de suscripción. Usa el botón &ldquo;Pagos&rdquo; en cualquier cliente para registrar su pago.
                </div>
              ) : (
                allPaymentsList.map(({ payment, company }) => (
                  <div
                    key={payment.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-teal-800 bg-white px-2 py-0.5 rounded border border-teal-200">
                          {payment.receiptNumber}
                        </span>
                        <span className="font-black text-slate-900 text-sm">
                          {company.name}
                        </span>
                        <span className="text-slate-500">({payment.periodLabel})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Fecha pago: {payment.dateFormatted} • Método: {payment.paymentMethod.toUpperCase()}
                        {payment.reference ? ` • Ref: ${payment.reference}` : ''} • Próximo corte:{' '}
                        <strong className="text-slate-700">
                          {formatShortDateEs(payment.newBillingDate)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-black text-sm text-emerald-700 mr-1">
                        L. {payment.amount.toLocaleString('es-HN', { minimumFractionDigits: 2 })}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadReceiptPDF(payment, company)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintReceiptPDF(payment, company)}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendPaymentReceiptWhatsApp(payment, company)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global / Targeted Announcements Modal */}
      {showAnnouncementsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-white text-sm sm:text-base">
                    Mensaje Global / Anuncios del Administrador SaaS
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Envía comunicados o avisos de actualización que aparecerán arriba en el sistema de todas las tiendas o de un cliente específico.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAnnouncementsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              <form
                onSubmit={handleCreateAnnouncement}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wide text-slate-900 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Publicar Nuevo Comunicado</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadRecentFeaturesPreset}
                    className="px-2.5 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 text-violet-900 font-extrabold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Cargar novedades recientes</span>
                  </button>
                </div>

                {/* Delivery Mode Toggle */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1.5">
                    Formato de envío
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAnnDisplayMode('animated-modal')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        annDisplayMode === 'animated-modal'
                          ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black text-slate-900">
                          Animación de Novedades
                        </span>
                        <span className="block text-[10px] text-slate-500 leading-snug">
                          Ventana animada con confeti y lista de funciones
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAnnDisplayMode('banner')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        annDisplayMode === 'banner'
                          ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <Megaphone className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black text-slate-900">
                          Banner superior
                        </span>
                        <span className="block text-[10px] text-slate-500 leading-snug">
                          Cinta discreta en la parte superior del sistema
                        </span>
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Destinatario *
                    </label>
                    <select
                      value={annTarget}
                      onChange={(e) => setAnnTarget(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="all">🌎 Todas las Tiendas Activas</option>
                      {companies.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          🏪 Solo {c.name} ({c.slug})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                      Tipo de Aviso
                    </label>
                    <select
                      value={annType}
                      onChange={(e) => setAnnType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                    >
                      <option value="update">🚀 Nueva Actualización / Función</option>
                      <option value="info">ℹ️ Comunicado Informativo</option>
                      <option value="warning">⚠️ Aviso Importante / Mantenimiento</option>
                      <option value="promo">🎁 Promoción de Plan SaaS</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                    Título del Comunicado *
                  </label>
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Ej. ¡Nuevas funciones disponibles en tu Punto de Venta!"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700 mb-1">
                    Mensaje para la(s) Tienda(s) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    placeholder="Escribe el detalle del aviso que verán al abrir su sistema..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800"
                  />
                </div>

                {/* Extra options only when Animated Modal mode is selected */}
                {annDisplayMode === 'animated-modal' && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Etiqueta superior
                        </label>
                        <input
                          type="text"
                          value={annVersionLabel}
                          onChange={(e) => setAnnVersionLabel(e.target.value)}
                          placeholder="Ej. v2.5 · Novedades"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Texto del botón
                        </label>
                        <input
                          type="text"
                          value={annCtaLabel}
                          onChange={(e) => setAnnCtaLabel(e.target.value)}
                          placeholder="¡Genial, empezar!"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Color de la animación
                        </label>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          {(
                            [
                              { id: 'emerald', bg: 'bg-emerald-500', label: 'Esmeralda' },
                              { id: 'violet', bg: 'bg-violet-500', label: 'Violeta' },
                              { id: 'indigo', bg: 'bg-indigo-500', label: 'Índigo' },
                              { id: 'amber', bg: 'bg-amber-500', label: 'Dorado' },
                            ] as const
                          ).map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setAnnAccentTheme(t.id)}
                              title={t.label}
                              className={`w-7 h-7 rounded-full ${t.bg} cursor-pointer transition-transform ${
                                annAccentTheme === t.id
                                  ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                                  : 'opacity-70 hover:opacity-100'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Feature Highlights List */}
                    <div className="space-y-2 pt-1 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase text-slate-600">
                          Funciones destacadas ({annFeatures.length}/6)
                        </span>
                        <button
                          type="button"
                          onClick={handleAddAnnFeature}
                          disabled={annFeatures.length >= 6}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Agregar función</span>
                        </button>
                      </div>

                      {annFeatures.length === 0 ? (
                        <p className="text-[11px] text-slate-400">
                          Opcional: agrega tarjetas animadas para destacar cada nueva función, o pulsa <strong>Cargar novedades recientes</strong> arriba.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {annFeatures.map((feat, idx) => (
                            <div
                              key={idx}
                              className="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2"
                            >
                              <input
                                type="text"
                                value={feat.emoji || ''}
                                onChange={(e) => handleUpdateAnnFeature(idx, 'emoji', e.target.value)}
                                maxLength={4}
                                placeholder="🚀"
                                className="w-10 px-1 py-1.5 rounded-lg border border-slate-300 bg-white text-center text-sm shrink-0"
                                title="Emoji o icono"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <input
                                  type="text"
                                  value={feat.title}
                                  onChange={(e) => handleUpdateAnnFeature(idx, 'title', e.target.value)}
                                  placeholder="Título de la nueva función..."
                                  className="w-full px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                                />
                                <input
                                  type="text"
                                  value={feat.description || ''}
                                  onChange={(e) =>
                                    handleUpdateAnnFeature(idx, 'description', e.target.value)
                                  }
                                  placeholder="Descripción corta (opcional)..."
                                  className="w-full px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveAnnFeature(idx)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                                title="Quitar función"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {annDisplayMode === 'animated-modal' && (
                    <button
                      type="button"
                      onClick={() => setPreviewAnnouncement(buildDraftAnnouncement())}
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Vista previa animada</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSavingAnnouncement}
                    className={`px-4 py-2 rounded-xl text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                      annDisplayMode === 'animated-modal'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {annDisplayMode === 'animated-modal' ? (
                      <Sparkles className="w-3.5 h-3.5" />
                    ) : (
                      <Megaphone className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isSavingAnnouncement
                        ? 'Publicando...'
                        : annDisplayMode === 'animated-modal'
                        ? 'Enviar Animación a Clientes'
                        : 'Enviar Comunicado Ahora'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Active & Historical Announcements List */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Comunicados Enviados ({(saasGlobalConfig?.announcements || []).length})
                </div>

                {!saasGlobalConfig?.announcements || saasGlobalConfig.announcements.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                    No hay comunicados activos en este momento.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {saasGlobalConfig.announcements.map((ann) => (
                      <div
                        key={ann.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                          ann.isActive
                            ? ann.displayMode === 'animated-modal'
                              ? 'bg-white border-emerald-300 shadow-2xs'
                              : 'bg-white border-amber-300 shadow-2xs'
                            : 'bg-slate-50 border-slate-200 opacity-60'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                                ann.isActive
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {ann.isActive ? 'Visible en Tiendas' : 'Oculto'}
                            </span>
                            {ann.displayMode === 'animated-modal' && (
                              <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-900 font-black text-[10px] inline-flex items-center gap-1">
                                <Sparkles className="w-2.5 h-2.5" />
                                Animado
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                              {ann.targetCompanySlug === 'all'
                                ? '🌎 Todas las tiendas'
                                : `🏪 Solo: ${ann.targetCompanySlug}`}
                            </span>
                            <span className="font-black text-slate-900">{ann.title}</span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">{ann.message}</p>
                          {ann.features && ann.features.length > 0 && (
                            <p className="text-[11px] font-semibold text-slate-500">
                              Incluye {ann.features.length} función(es) destacada(s)
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAnnouncement({
                                ...ann,
                                displayMode: 'animated-modal',
                                accentTheme: ann.accentTheme || 'emerald',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 font-bold text-[11px] cursor-pointer inline-flex items-center gap-1"
                            title="Ver animación a pantalla completa"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Ver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAnnouncementDisplayMode(ann.id)}
                            className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer inline-flex items-center gap-1 ${
                              ann.displayMode === 'animated-modal'
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                            }`}
                            title={
                              ann.displayMode === 'animated-modal'
                                ? 'Cambiar a banner superior'
                                : 'Convertir a animación de pantalla completa'
                            }
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {ann.displayMode === 'animated-modal'
                                ? 'A banner'
                                : 'Hacer animación'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAnnouncementActive(ann.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                          >
                            {ann.isActive ? 'Desactivar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnouncement(ann.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Eliminar comunicado"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Preview of Animated "What's New" Announcement */}
      {previewAnnouncement && (
        <WhatsNewModal
          announcement={previewAnnouncement}
          brandName={saasGlobalConfig?.saasBrandName || 'MIAPPHN'}
          isPreview
          onDismiss={() => setPreviewAnnouncement(null)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteSlug && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 border border-slate-200 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-sm">¿Eliminar este cliente?</h3>
                <p className="text-xs text-slate-500">
                  Se quitará el acceso de la empresa <strong className="text-slate-800">{confirmDeleteSlug}</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSlug(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteSlug;
                  setConfirmDeleteSlug(null);
                  await onDeleteCompany(target);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Client Company Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-black text-slate-900 text-sm sm:text-base">
                    {editingCompany ? `Editar Cliente: ${editingCompany.name}` : 'Registrar Nuevo Cliente / Empresa'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Cada cliente tiene su propio inventario, marca, límites de plan y funciones personalizadas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* #2 1-Click Commercial Plan Presets */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                <div className="text-xs font-black text-indigo-950 flex items-center gap-1.5 uppercase tracking-wide">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span>Seleccionar Paquete de Plan con 1 Clic (Precios + Límites + Módulos)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SAAS_PLAN_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPlanPresetToForm(preset)}
                      className="p-2.5 rounded-xl bg-white hover:bg-indigo-100/60 border border-indigo-200 text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-xs text-slate-900">{preset.name}</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-extrabold text-[10px]">
                          L. {preset.price}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{preset.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Nombre del Negocio *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="Ej. Comercial Rivera"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Código Único (ID de Acceso) *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!!editingCompany}
                    value={slug}
                    onChange={(e) => setSlug(normalizeCompanySlug(e.target.value))}
                    placeholder="ej. rivera"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs font-extrabold text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Nombre del Dueño / Contacto
                  </label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Ej. Carlos Martínez"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    WhatsApp del Cliente
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 50499887766"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-amber-50/60 border border-amber-200/80">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-amber-900 mb-1">
                    {editingCompany && isMaskedOrHashedPassword(editingCompany.adminPassword)
                      ? 'Nueva Clave Admin (Opcional)'
                      : 'Contraseña Administrador Cliente *'}
                  </label>
                  <input
                    type="text"
                    required={!editingCompany || !isMaskedOrHashedPassword(editingCompany.adminPassword)}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder={
                      editingCompany && isMaskedOrHashedPassword(editingCompany.adminPassword)
                        ? 'Dejar vacío para mantener la clave actual'
                        : 'Ej. RIVERA2026'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-amber-900 mb-1">
                    Estado del Servicio (Control de Mora)
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="active">✅ Activo (Al día - Permitir acceso)</option>
                    <option value="suspended">⛔ En Mora / Suspendido (Bloquear app)</option>
                  </select>
                </div>
              </div>

              {status === 'suspended' && (
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-rose-700 mb-1">
                    Motivo de Mora / Mensaje de Bloqueo para el Cliente
                  </label>
                  <input
                    type="text"
                    value={moraReason}
                    onChange={(e) => setMoraReason(e.target.value)}
                    placeholder="Ej. Mensualidad vencida — Pendiente de pago"
                    className="w-full px-3 py-2 rounded-xl border border-rose-300 bg-rose-50/40 text-xs font-bold text-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Modalidad / Plan
                  </label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                  >
                    <option value="mensual">Mensual</option>
                    <option value="anual">Anual</option>
                    <option value="vitalicio">Pago Único</option>
                    <option value="prueba">Prueba Gratis</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Precio Acordado (L.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Próximo Corte / Pago
                  </label>
                  <input
                    type="date"
                    value={nextBillingDate}
                    onChange={(e) => setNextBillingDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              {/* Auto-Suspend Checkbox for this client */}
              <label className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs cursor-pointer">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoSuspendClient}
                    onChange={(e) => setAutoSuspendClient(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  <span className="font-bold text-slate-800">
                    🤖 Suspender automáticamente si supera su fecha de corte + {gracePeriodDays} días de gracia
                  </span>
                </div>
              </label>

              {/* Starter Template Selection when Creating a New Client */}
              {!editingCompany && (
                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                  <label className="block text-[11px] font-extrabold uppercase text-emerald-900 mb-1">
                    📦 ¿Cargar Catálogo Inicial de Ejemplo al Crear la Tienda?
                  </label>
                  <select
                    value={initialStarterTemplate}
                    onChange={(e) => setInitialStarterTemplate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-slate-900"
                  >
                    <option value="none">Iniciar con inventario en blanco (0 artículos)</option>
                    <option value="ropa_calzado">👕 Plantilla Ropa, Boutique y Calzado</option>
                    <option value="pulperia_abarrotes">🛒 Plantilla Pulpería, Mini Súper y Abarrotería</option>
                    <option value="ferreteria_repuestos">🔧 Plantilla Ferretería, Repuestos y Herramientas</option>
                    <option value="farmacia_cosmeticos">💄 Plantilla Cosméticos, Perfumería y Variedades</option>
                    <option value="restaurante_cafeteria">🍽️ Plantilla Restaurante, Comedor, Cafetería y Bar</option>
                  </select>
                </div>
              )}

              {/* Plan Quotas (Max Products & Max Users) */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                      Máximo de Productos (0 = Sin límite)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={maxProducts}
                      onChange={(e) => setMaxProducts(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-black text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                      Máximo de Colaboradores (0 = Sin límite)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={maxUsers}
                      onChange={(e) => setMaxUsers(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-black text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  Eslogan o Giro del Negocio
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Ej. Calzado, Ropa y Accesorios"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
                />
              </div>

              {/* Per-Client Module & Feature Permissions Section */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div>
                    <div className="text-xs font-black text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
                      <Sliders className="w-3.5 h-3.5 text-teal-600" />
                      <span>Permisos de Funciones ({allowedModules.length}/{ALL_COMPANY_MODULES.length})</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAllowedModules([...ALL_COMPANY_MODULES])}
                      className="px-2 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-[10px] font-extrabold cursor-pointer"
                    >
                      Marcar Todos
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAllowedModules(['dashboard', 'sales', 'inventory', 'price-checker', 'settings'])
                      }
                      className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[10px] font-extrabold cursor-pointer"
                    >
                      Solo Básico POS
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SAAS_MODULE_OPTIONS.map((mod) => {
                    const Icon = mod.icon;
                    const checked = allowedModules.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 select-none text-xs ${
                          checked
                            ? 'bg-white border-emerald-400 text-slate-900 shadow-2xs'
                            : 'bg-slate-100/70 border-slate-200 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleFormModule(mod.id)}
                          className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                        />
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${checked ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span className="font-bold truncate">{mod.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Ventas Online / Live (TikTok & Redes) toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    allowedModules.includes('online-sales')
                      ? 'bg-rose-50 border-rose-300 text-rose-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={allowedModules.includes('online-sales')}
                      onChange={() => handleToggleFormModule('online-sales')}
                      className="rounded text-rose-600 focus:ring-rose-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <Video className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar Panel de Ventas Online / Live (TikTok, Redes, Guías y Ganancias)
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {allowedModules.includes('online-sales') ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Recargas Tigo y Claro toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    allowedModules.includes('recharges')
                      ? 'bg-sky-50 border-sky-300 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={allowedModules.includes('recharges')}
                      onChange={() => handleToggleFormModule('recharges')}
                      className="rounded text-[#00377B] focus:ring-[#00377B] w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <Smartphone className="w-3.5 h-3.5 text-[#00377B] shrink-0" />
                    <span className="font-bold">
                      Habilitar Módulo de Recargas Tigo y Claro (Saldos, Ventas, Gastos y Ganancias)
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {allowedModules.includes('recharges') ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Delivery D'VOLADA toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    enableDeliveryDvolada
                      ? 'bg-orange-50 border-orange-300 text-orange-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableDeliveryDvolada}
                      onChange={(e) => setEnableDeliveryDvolada(e.target.checked)}
                      className="rounded text-orange-600 focus:ring-orange-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <Truck className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar integración Delivery D&apos;VOLADA en su Catálogo Digital
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {enableDeliveryDvolada ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Contrato de Crédito con Reserva de Dominio toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    enableCreditContract
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableCreditContract}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEnableCreditContract(checked);
                        if (checked && !enableDigitalSignature) {
                          setEnableDigitalSignature(true);
                        } else if (!checked) {
                          setEnableDigitalSignature(false);
                        }
                      }}
                      className="rounded text-amber-600 focus:ring-amber-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <ScrollText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar Contrato de Crédito con Reserva de Dominio (Ventas Fiadas y Cuentas por Cobrar)
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {enableCreditContract ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Firma Digital en Pantalla toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    enableDigitalSignature && enableCreditContract
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableDigitalSignature && enableCreditContract}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEnableDigitalSignature(checked);
                        if (checked) {
                          setEnableCreditContract(true);
                        }
                      }}
                      className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <PenTool className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar Firma Digital en Pantalla para el Contrato de Crédito (Móvil / Tablet / PC)
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {enableDigitalSignature && enableCreditContract ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Módulo de Garantías por Artículo y Consulta por Código toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    enableWarrantyModule
                      ? 'bg-teal-50 border-teal-300 text-teal-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableWarrantyModule}
                      onChange={(e) => setEnableWarrantyModule(e.target.checked)}
                      className="rounded text-teal-600 focus:ring-teal-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar Módulo de Garantías por Código de Artículo y Consultar Garantía
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {enableWarrantyModule ? 'Activado' : 'Oculto'}
                  </span>
                </label>

                {/* Calculadora de Crédito, Ganancias y Pase a POS toggle */}
                <label
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 select-none text-xs ${
                    enableCreditCalculator
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={enableCreditCalculator}
                      onChange={(e) => setEnableCreditCalculator(e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500 w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <Calculator className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="font-bold">
                      Habilitar Calculadora de Crédito, Ganancias y Pase a POS (Verificador ≥ L. 4,000)
                    </span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                    {enableCreditCalculator ? 'Activado' : 'Oculto'}
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSaving
                    ? 'Guardando...'
                    : editingCompany
                    ? 'Guardar Cambios'
                    : 'Crear Empresa Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Live Security & Penetration Lab Modal for SaaS Admin */}
      {showSecurityLabModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-3xl relative shadow-2xl">
            <div className="sticky top-3 right-3 z-30 flex justify-end px-4 pt-3 pointer-events-none">
              <button
                type="button"
                onClick={() => setShowSecurityLabModal(false)}
                className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900/95 hover:bg-rose-600 text-white text-xs font-extrabold border border-slate-700 shadow-lg transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Cerrar Laboratorio</span>
              </button>
            </div>
            <div className="-mt-12">
              <SecurityAuditPanel
                storeName={saasGlobalConfig?.saasBrandName || 'Plataforma Central SaaS'}
                companyId={activeCompanyId}
                accessPassword={HASHED_PASSWORD_MASK}
                inventoryCount={companies.length * 100}
                salesCount={allPaymentsList.length}
                auditHistoryCount={companies.length}
                showToast={showToast}
              />
            </div>
          </div>
        </div>
      )}

      {/* SaaS Usage & Licensing Contract Generator Modal */}
      <SaaSContractModal
        isOpen={showContractModal}
        initialCompany={contractModalCompany}
        companies={companies}
        saasGlobalConfig={saasGlobalConfig}
        onClose={() => setShowContractModal(false)}
        onSaveCompany={onSaveCompany}
        onSaveSaaSGlobalConfig={onSaveSaaSGlobalConfig}
        showToast={showToast}
      />

      {/* Client App Keys, Credentials, Users & Official Dossier Handover Modal */}
      <ClientAppKeysDossierModal
        isOpen={showKeysDossierModal}
        initialCompany={keysDossierCompany}
        companies={companies}
        saasGlobalConfig={saasGlobalConfig}
        onClose={() => setShowKeysDossierModal(false)}
        onSaveCompany={onSaveCompany}
        onOpenContractModal={(comp) => {
          setShowKeysDossierModal(false);
          setContractModalCompany(comp);
          setShowContractModal(true);
        }}
        onOpenPaymentModal={(comp) => {
          setShowKeysDossierModal(false);
          openPaymentModal(comp);
        }}
        onOpenPermissionsModal={(comp) => {
          setShowKeysDossierModal(false);
          openPermissionsModal(comp);
        }}
        onDownloadBackupCSV={(comp) => handleDownloadClientBackupCSV(comp)}
        onDownloadBackupJSON={(comp) => handleDownloadClientBackupJSON(comp)}
        showToast={showToast}
      />

      {/* SaaS Demo Requests & Commercial Leads Modal (from miapphn.online) */}
      {showDemoRequestsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-white truncate">
                    Solicitudes de Demo y Prospectos Registrados ({demoRequests.length})
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    Clientes potenciales registrados desde el Panel de Venta Oficial en{' '}
                    <span className="text-emerald-400 font-mono">
                      {getOfficialAppBaseUrl(saasGlobalConfig?.customDomain)}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDemoRequestsModal(false)}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter & Sales Portal Link Bar */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDemoFilterStatus('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                    demoFilterStatus === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Todas ({demoRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDemoFilterStatus('pending')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                    demoFilterStatus === 'pending'
                      ? 'bg-rose-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Pendientes ({pendingDemoRequestsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDemoFilterStatus('demo_created')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                    demoFilterStatus === 'demo_created'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Demos Entregados (
                  {demoRequests.filter((r) => r.status === 'demo_created').length})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const salesUrl = getOfficialAppBaseUrl(saasGlobalConfig?.customDomain);
                    navigator.clipboard?.writeText(salesUrl);
                    showToast(`Enlace de ventas copiado: ${salesUrl}`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-teal-600" />
                  <span>Copiar Link de Ventas</span>
                </button>
                {onOpenSalesLanding && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDemoRequestsModal(false);
                      onOpenSalesLanding();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Ver Página de Ventas</span>
                  </button>
                )}
              </div>
            </div>

            {/* Requests List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-100/70">
              {demoRequests
                .filter((r) => {
                  if (demoFilterStatus === 'pending') return r.status === 'pending';
                  if (demoFilterStatus === 'demo_created') return r.status === 'demo_created';
                  return true;
                })
                .map((req) => {
                  const isProvisioning = provisioningDemoId === req.id;
                  const base = getOfficialAppBaseUrl(saasGlobalConfig?.customDomain);
                  return (
                    <div
                      key={req.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded bg-slate-900 text-emerald-400">
                              {req.requestCode}
                            </span>
                            <h3 className="text-sm sm:text-base font-black text-slate-900">
                              {req.businessName}
                            </h3>
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                                req.status === 'pending'
                                  ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                  : req.status === 'demo_created'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : req.status === 'converted'
                                  ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {req.status === 'pending'
                                ? 'Pendiente de Activar'
                                : req.status === 'demo_created'
                                ? 'Demo Creado y Activo'
                                : req.status === 'converted'
                                ? 'Cliente Contratado'
                                : req.status === 'contacted'
                                ? 'Contactado'
                                : 'Archivado'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            Propietario: <strong className="text-slate-800">{req.contactName}</strong> •
                            WhatsApp: <strong className="text-emerald-700 font-mono">{req.phone}</strong> •
                            Ciudad: <strong className="text-slate-700">{req.city}</strong>
                          </div>
                        </div>

                        <div className="text-right text-[11px] text-slate-400 shrink-0">
                          <div>{req.dateFormatted}</div>
                          <div className="font-bold text-teal-700">{req.planLabel}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200/70">
                        <div>
                          <span className="text-slate-400 font-semibold">Rubro: </span>
                          <span className="font-bold text-slate-700">{req.businessType}</span>
                        </div>
                        {req.email && (
                          <div>
                            <span className="text-slate-400 font-semibold">Correo: </span>
                            <span className="font-bold text-slate-700">{req.email}</span>
                          </div>
                        )}
                        {req.notes && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-400 font-semibold">Comentarios: </span>
                            <span className="font-semibold text-slate-700">{req.notes}</span>
                          </div>
                        )}
                        {req.createdTenantSlug && (
                          <div className="sm:col-span-2 pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="font-mono text-[11px] text-emerald-800">
                              Link Demo:{' '}
                              <strong>
                                {base}/?empresa={req.createdTenantSlug}
                              </strong>{' '}
                              • Clave: <strong>{req.createdTenantPassword || 'DEMO'}</strong>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {req.status !== 'demo_created' ? (
                            <button
                              type="button"
                              disabled={isProvisioning}
                              onClick={() => handleInstantCreateDemoFromRequest(req)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs shadow-xs cursor-pointer transition-all"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              <span>
                                {isProvisioning
                                  ? 'Creando Tienda Demo...'
                                  : 'Crear Demo 7 Días y Enviar por WhatsApp'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleSendDemoCredentialsWhatsApp(
                                  req,
                                  req.createdTenantSlug || normalizeCompanySlug(req.businessName),
                                  req.createdTenantPassword || 'ADMIN2026',
                                  computeNextBillingDateFromCurrent(undefined, 'prueba')
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer transition-all"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>Reenviar Link Demo por WhatsApp</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              const cleanPhone = (req.phone || '').replace(/\D/g, '');
                              const formattedPhone =
                                cleanPhone.length === 8 ? `504${cleanPhone}` : cleanPhone;
                              const msg = `Hola *${req.contactName}*, te saludamos de *${
                                saasGlobalConfig?.saasBrandName || 'MIAPPHN.ONLINE'
                              }* respecto a tu solicitud de *${req.planLabel}* para tu negocio *${
                                req.businessName
                              }*.`;
                              window.open(
                                `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(
                                  msg
                                )}`,
                                '_blank',
                                'noopener,noreferrer'
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Contactar</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={req.status}
                            onChange={(e) =>
                              handleUpdateDemoRequestStatus(
                                req,
                                e.target.value as SaaSDemoRequest['status']
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700"
                          >
                            <option value="pending">Pendiente</option>
                            <option value="contacted">Contactado</option>
                            <option value="demo_created">Demo Creado</option>
                            <option value="converted">Cliente Activo</option>
                            <option value="archived">Archivado</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => handleDeleteDemoRequest(req.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Eliminar solicitud"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

              {demoRequests.length === 0 && (
                <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
                  <Sparkles className="w-8 h-8 text-emerald-500 mx-auto" />
                  <h3 className="text-sm font-black text-slate-800">
                    Aún no hay solicitudes de Demo registradas
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Cuando tus prospectos entren a{' '}
                    <strong>{getOfficialAppBaseUrl(saasGlobalConfig?.customDomain)}</strong> y
                    registren sus datos para pedir un Demo o Plan, aparecerán aquí en tiempo real.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
