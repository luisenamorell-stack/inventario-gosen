import React, { useState, useMemo } from 'react';
import {
  UserAccount,
  StoreSettings,
  ActiveTab,
  UserRole,
  StoreWarehousesData,
  WarehouseLocation,
  isStoreCreditCalculatorEnabled,
} from '../types';
import {
  getDefaultWarehousesForStore,
  HASHED_PASSWORD_MASK,
  isMaskedOrHashedPassword,
} from '../firebase/firestoreService';
import {
  Users,
  UserPlus,
  ShieldCheck,
  User,
  Key,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  Save,
  X,
  Lock,
  Boxes,
  ShoppingCart,
  List,
  FileText,
  ClipboardCheck,
  Tag,
  Truck,
  Store,
  Globe,
  Activity,
  AlertCircle,
  Eye,
  EyeOff,
  Video,
  UtensilsCrossed,
  Calculator,
  Smartphone
} from 'lucide-react';

interface UserManagementViewProps {
  users: UserAccount[];
  storeSettings: StoreSettings;
  warehousesData?: StoreWarehousesData;
  companyAllowedModules?: ActiveTab[];
  storeHasCreditCalculator?: boolean;
  maxUsers?: number;
  onSaveUser: (user: UserAccount) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const TAB_MODULES: { id: ActiveTab; label: string; description: string; icon: React.ComponentType<{ className?: string }> }[] = [
  {
    id: 'sales',
    label: 'Ventas y Facturación (POS)',
    description: 'Permite cobrar, generar facturas/tickets y registrar ventas',
    icon: ShoppingCart,
  },
  {
    id: 'restaurant',
    label: 'Restaurante, Mesas y Comandera',
    description: 'Toma de órdenes por mesa, envío de comandas a cocina y cobro',
    icon: UtensilsCrossed,
  },
  {
    id: 'online-sales',
    label: 'Ventas Online / Live (TikTok y Redes)',
    description: 'Permite registrar pedidos de Lives/Redes, envíos, guías y control de ganancias online',
    icon: Video,
  },
  {
    id: 'recharges',
    label: 'Recargas Tigo y Claro',
    description: 'Control de saldos electrónicos, ventas de recargas/paquetes, gastos y ganancia neta',
    icon: Smartphone,
  },
  {
    id: 'inventory',
    label: 'Control de Inventario',
    description: 'Permite consultar lista de artículos y stock en tienda',
    icon: List,
  },
  {
    id: 'warehouses',
    label: 'Bodegas y Traslados',
    description: 'Permite ver existencias por bodega y realizar traslados de mercadería',
    icon: Boxes,
  },
  {
    id: 'price-checker',
    label: 'Consultar Precio',
    description: 'Terminal rápida de consulta de precios con escáner',
    icon: Tag,
  },
  {
    id: 'catalog',
    label: 'Catálogo Digital',
    description: 'Acceso a enlace del catálogo online de la tienda',
    icon: Globe,
  },
  {
    id: 'purchases',
    label: 'Compras e Ingresos',
    description: 'Permite ingresar facturas de compra de proveedores',
    icon: FileText,
  },
  {
    id: 'audit',
    label: 'Conteo y Auditoría de Stock',
    description: 'Permite realizar conteo físico de inventario',
    icon: ClipboardCheck,
  },
  {
    id: 'suppliers',
    label: 'Directorio de Proveedores',
    description: 'Consulta datos de contacto de proveedores',
    icon: Truck,
  },
  {
    id: 'dashboard',
    label: 'Panel de Control (Dashboard)',
    description: 'Vista general con indicadores financieros',
    icon: Boxes,
  },
  {
    id: 'activity',
    label: 'Registro de Movimientos',
    description: 'Permite auditar acciones realizadas por el personal',
    icon: Activity,
  },
];

export const UserManagementView: React.FC<UserManagementViewProps> = ({
  users,
  storeSettings,
  warehousesData,
  companyAllowedModules,
  storeHasCreditCalculator,
  maxUsers = 0,
  onSaveUser,
  onDeleteUser,
  showToast,
}) => {
  const isGosen = (storeSettings.companyId || 'gosen') === 'gosen';
  const effectiveStoreCreditCalcEnabled =
    storeHasCreditCalculator !== undefined
      ? Boolean(storeHasCreditCalculator)
      : isStoreCreditCalculatorEnabled(storeSettings);
  const effectiveCompanyModules = companyAllowedModules || storeSettings.allowedModules;
  const availableTabModules =
    effectiveCompanyModules && effectiveCompanyModules.length > 0
      ? TAB_MODULES.filter((tm) => effectiveCompanyModules.includes(tm.id))
      : TAB_MODULES;

  const isWarehousesModuleEnabled = useMemo(() => {
    const companyHasWh = !effectiveCompanyModules || effectiveCompanyModules.includes('warehouses');
    const storeHasWh = !storeSettings.allowedModules || storeSettings.allowedModules.includes('warehouses');
    return companyHasWh && storeHasWh;
  }, [effectiveCompanyModules, storeSettings.allowedModules]);

  const activeWarehouses = useMemo<WarehouseLocation[]>(() => {
    const list =
      warehousesData?.warehouses && warehousesData.warehouses.length > 0
        ? warehousesData.warehouses
        : getDefaultWarehousesForStore();
    const active = list.filter((w) => w.isActive !== false);
    return active.length > 0 ? active : list;
  }, [warehousesData]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('collaborator');
  const [isActive, setIsActive] = useState(true);
  const [allowedTabs, setAllowedTabs] = useState<ActiveTab[]>([
    'sales',
    'inventory',
    'price-checker',
    'catalog',
  ]);
  const [canEditSales, setCanEditSales] = useState<boolean>(true);
  const [canCancelSales, setCanCancelSales] = useState<boolean>(false);
  const [canViewCostsAndProfits, setCanViewCostsAndProfits] = useState<boolean>(false);
  const [canUseCreditCalculator, setCanUseCreditCalculator] = useState<boolean>(false);
  const [canViewPriceCheckerCost, setCanViewPriceCheckerCost] = useState<boolean>(false);
  const [isRouteCollector, setIsRouteCollector] = useState<boolean>(false);
  const [routeCollectorScope, setRouteCollectorScope] = useState<'all' | 'assigned'>('all');
  const [restrictWarehouses, setRestrictWarehouses] = useState<boolean>(false);
  const [allowedWarehouseIds, setAllowedWarehouseIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserAccount | null>(null);

  const handleOpenNewUser = () => {
    const effectiveMax = maxUsers || storeSettings.maxUsers || 0;
    if (effectiveMax > 0 && users.length >= effectiveMax) {
      showToast(
        `Has alcanzado el límite de tu plan (${users.length}/${effectiveMax} colaboradores). Contacta al Administrador SaaS para ampliar tu plan.`,
        'warning'
      );
      return;
    }
    setEditingUser(null);
    setName('');
    setUsername('');
    setPassword('');
    setRole('collaborator');
    setIsActive(true);
    const defaultCollabTabs = (['sales', 'inventory', 'price-checker', 'catalog'] as ActiveTab[]).filter(
      (t) => !effectiveCompanyModules || effectiveCompanyModules.includes(t)
    );
    setAllowedTabs(defaultCollabTabs.length > 0 ? defaultCollabTabs : availableTabModules.map((t) => t.id));
    setCanEditSales(true);
    setCanCancelSales(false);
    setCanViewCostsAndProfits(false);
    setCanUseCreditCalculator(false);
    setCanViewPriceCheckerCost(false);
    setIsRouteCollector(false);
    setRouteCollectorScope('all');
    setRestrictWarehouses(false);
    setAllowedWarehouseIds(activeWarehouses.map((w) => w.id));
    setIsModalOpen(true);
  };

  const handleOpenEditUser = (user: UserAccount) => {
    setEditingUser(user);
    setName(user.name);
    setUsername(user.username);
    setPassword(isMaskedOrHashedPassword(user.password) ? '' : user.password || '');
    setRole(user.role);
    setIsActive(user.isActive);
    setAllowedTabs(user.allowedTabs || ['sales', 'inventory', 'price-checker']);
    setCanEditSales(
      user.salesPermissions?.canEditSales !== undefined ? user.salesPermissions.canEditSales : true
    );
    setCanCancelSales(Boolean(user.salesPermissions?.canCancelSales));
    setCanViewCostsAndProfits(Boolean(user.salesPermissions?.canViewCostsAndProfits));
    setCanUseCreditCalculator(Boolean(user.salesPermissions?.canUseCreditCalculator));
    setCanViewPriceCheckerCost(Boolean(user.salesPermissions?.canViewPriceCheckerCost));
    setIsRouteCollector(Boolean(user.salesPermissions?.isRouteCollector));
    setRouteCollectorScope(
      user.salesPermissions?.routeCollectorScope === 'assigned' ? 'assigned' : 'all'
    );
    const savedWhIds =
      user.salesPermissions?.allowedWarehouseIds || user.allowedWarehouseIds || [];
    const validSavedWhIds = savedWhIds.filter((id) =>
      activeWarehouses.some((w) => w.id === id)
    );
    if (validSavedWhIds.length > 0) {
      setRestrictWarehouses(true);
      setAllowedWarehouseIds(validSavedWhIds);
    } else {
      setRestrictWarehouses(false);
      setAllowedWarehouseIds(activeWarehouses.map((w) => w.id));
    }
    setIsModalOpen(true);
  };

  const handleToggleWarehousePermission = (warehouseId: string) => {
    setRestrictWarehouses(true);
    setAllowedWarehouseIds((prev) => {
      if (prev.includes(warehouseId)) {
        return prev.filter((id) => id !== warehouseId);
      }
      return [...prev, warehouseId];
    });
  };

  const handleToggleTabPermission = (tabId: ActiveTab) => {
    if (allowedTabs.includes(tabId)) {
      setAllowedTabs(allowedTabs.filter((t) => t !== tabId));
    } else {
      setAllowedTabs([...allowedTabs, tabId]);
    }
  };

  const handleSelectAllTabs = () => {
    setAllowedTabs(availableTabModules.map((t) => t.id));
  };

  const handleDeselectAllTabs = () => {
    const basic = (['sales', 'price-checker'] as ActiveTab[]).filter(
      (t) => !effectiveCompanyModules || effectiveCompanyModules.includes(t)
    );
    setAllowedTabs(basic.length > 0 ? basic : availableTabModules.slice(0, 1).map((t) => t.id));
  };

  const handleSubmitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Ingresa el nombre del colaborador.', 'error');
      return;
    }
    if (!username.trim()) {
      showToast('Ingresa un usuario para iniciar sesión.', 'error');
      return;
    }
    const hasExistingProtectedPassword = Boolean(
      editingUser && isMaskedOrHashedPassword(editingUser.password)
    );
    if (!password.trim() && !hasExistingProtectedPassword) {
      showToast('Ingresa la contraseña de acceso.', 'error');
      return;
    }
    if (role === 'collaborator' && allowedTabs.length === 0) {
      showToast('Selecciona al menos un módulo habilitado para el colaborador.', 'error');
      return;
    }
    if (
      role === 'collaborator' &&
      isWarehousesModuleEnabled &&
      allowedTabs.includes('sales') &&
      restrictWarehouses &&
      allowedWarehouseIds.length === 0
    ) {
      showToast(
        'Selecciona al menos una bodega autorizada para que el colaborador pueda facturar.',
        'error'
      );
      return;
    }

    // Check duplicate username
    const cleanUsername = username.trim().toLowerCase();
    const existing = users.find(
      (u) => u.username.toLowerCase() === cleanUsername && u.id !== editingUser?.id
    );
    if (existing) {
      showToast(`El usuario "${cleanUsername}" ya existe. Elige otro nombre de usuario.`, 'error');
      return;
    }

    const effectiveAllowedWhIds =
      role === 'admin' || !restrictWarehouses
        ? []
        : allowedWarehouseIds.filter((id) => activeWarehouses.some((w) => w.id === id));

    setIsSaving(true);
    try {
      const userPayload: UserAccount = {
        id: editingUser ? editingUser.id : `usr_${Date.now()}`,
        name: name.trim(),
        username: cleanUsername,
        password: password.trim() || (editingUser ? HASHED_PASSWORD_MASK : ''),
        role,
        isActive,
        allowedTabs: role === 'admin' ? availableTabModules.map((t) => t.id) : allowedTabs,
        allowedWarehouseIds: effectiveAllowedWhIds,
        salesPermissions: {
          canEditSales,
          canCancelSales,
          canViewCostsAndProfits,
          canUseCreditCalculator,
          canViewPriceCheckerCost,
          isRouteCollector,
          routeCollectorScope,
          allowedWarehouseIds: effectiveAllowedWhIds,
        },
        createdAt: editingUser ? editingUser.createdAt : Date.now(),
      };

      await onSaveUser(userPayload);
      showToast(
        editingUser
          ? `Colaborador "${userPayload.name}" actualizado con éxito.`
          : `Colaborador "${userPayload.name}" registrado correctamente.`,
        'success'
      );
      setIsModalOpen(false);
    } catch (error) {
      showToast('Error al guardar datos del usuario.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    try {
      await onDeleteUser(userToDelete.id);
      showToast(`Usuario "${userToDelete.name}" eliminado correctamente.`, 'info');
      setUserToDelete(null);
    } catch (error) {
      showToast('Error al eliminar usuario.', 'error');
    }
  };

  return (
    <div className="flex-1 min-h-0 h-full w-full bg-slate-50 overflow-y-auto scroll-container p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 pb-36 md:pb-24">
      {/* Header Banner */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0 border border-emerald-200">
            <Users className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight leading-snug">
                Gestión de Usuarios y Colaboradores
              </h1>
              {(maxUsers || storeSettings.maxUsers || 0) > 0 && (
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold border ${
                    users.length >= (maxUsers || storeSettings.maxUsers || 0)
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                  }`}
                >
                  Plan: {users.length} / {maxUsers || storeSettings.maxUsers} colaboradores
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              Crea perfiles para tus empleados, asigna contraseñas y limita el acceso únicamente a los módulos autorizados.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenNewUser}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all shrink-0 active:scale-95"
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          <span>Crear Nuevo Colaborador</span>
        </button>
      </div>

      {/* Admin Credentials Info Card */}
      <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 font-bold">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Usuario Administrador Principal
            </div>
            <div className="font-extrabold text-sm text-white mt-0.5">
              Acceso Máximo al Sistema
            </div>
            <div className="text-xs text-slate-300 font-mono mt-0.5">
              Contraseña Master Configurada:{' '}
              {isMaskedOrHashedPassword(storeSettings.accessPassword) ? (
                <span className="font-black text-emerald-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Protegida con Hash scrypt
                </span>
              ) : (
                <span className="font-black text-amber-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                  {storeSettings.accessPassword || (isGosen ? 'GOSEN2026' : 'ADMIN2026')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 bg-slate-800/80 p-3 rounded-xl border border-slate-700/80 max-w-md">
          💡 Puedes cambiar la contraseña master de Administrador en la pestaña <strong className="text-white font-bold">Ajustes Tienda</strong>.
        </div>
      </div>

      {/* Users List Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span>Lista de Colaboradores Registrados ({users.length})</span>
          </h2>
        </div>

        {users.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
            <Users className="w-12 h-12 text-slate-300 mx-auto stroke-1" />
            <div className="font-bold text-slate-800 text-base">No hay colaboradores registrados aún</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Presiona el botón "Crear Nuevo Colaborador" para otorgar credenciales y permisos específicos a tus cajeros o empleados.
            </p>
            <button
              onClick={handleOpenNewUser}
              className="mt-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Registrar Primer Colaborador</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {users.map((u) => {
              const isUserActive = u.isActive !== false;
              const allowedTabsCount = u.allowedTabs?.length || 0;

              return (
                <div
                  key={u.id}
                  className={`bg-white p-5 rounded-2xl border transition-all shadow-xs flex flex-col justify-between space-y-4 ${
                    isUserActive
                      ? 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
                      : 'border-slate-200/80 bg-slate-50/60 opacity-80'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 ${
                            u.role === 'admin'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          <User className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-slate-900 text-sm truncate">{u.name}</h3>
                          <span className="font-mono text-xs text-slate-500 block truncate">
                            @{u.username}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                          isUserActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {isUserActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between text-slate-600 bg-slate-50 p-2 rounded-xl border border-slate-100 font-mono">
                        <span className="text-slate-400 font-sans">Contraseña:</span>
                        <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {isMaskedOrHashedPassword(u.password) ? '•••••••• (Cifrada)' : u.password}
                        </span>
                      </div>

                      <div className="text-slate-600 space-y-1">
                        <div className="font-bold text-[11px] uppercase tracking-wider text-slate-400">
                          Módulos Habilitados ({allowedTabsCount}):
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {u.allowedTabs && u.allowedTabs.length > 0 ? (
                            u.allowedTabs.map((tabKey) => {
                              const moduleDef = TAB_MODULES.find((tm) => tm.id === tabKey);
                              return (
                                <span
                                  key={tabKey}
                                  className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-lg text-[10px] font-bold"
                                >
                                  {moduleDef?.label.split(' ')[0] || tabKey}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-rose-500 font-medium">Sin permisos asignados</span>
                          )}
                        </div>
                      </div>

                      {u.role !== 'admin' && u.allowedTabs?.includes('price-checker') && (
                        <div className="pt-1 flex flex-wrap gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              u.salesPermissions?.canViewPriceCheckerCost
                                ? 'bg-teal-50 text-teal-900 border-teal-300'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {u.salesPermissions?.canViewPriceCheckerCost ? (
                              <Eye className="w-3 h-3 shrink-0" />
                            ) : (
                              <Lock className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {u.salesPermissions?.canViewPriceCheckerCost
                                ? 'Precio Costo (Consultar): Visible'
                                : 'Precio Costo (Consultar): Oculto'}
                            </span>
                          </span>
                          {effectiveStoreCreditCalcEnabled && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                u.salesPermissions?.canUseCreditCalculator
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              <Calculator className="w-3 h-3 shrink-0" />
                              <span>
                                {u.salesPermissions?.canUseCreditCalculator
                                  ? 'Calculadora Crédito & Ganancias: Permitida'
                                  : '🔒 Calculadora Crédito: Bloqueada'}
                              </span>
                            </span>
                          )}
                        </div>
                      )}

                      {u.role !== 'admin' && u.allowedTabs?.includes('sales') && (
                        <div className="pt-1.5 border-t border-slate-100 space-y-2">
                          {isWarehousesModuleEnabled && activeWarehouses.length > 0 && (
                            <div className="space-y-1">
                              <div className="font-bold text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                <Boxes className="w-3 h-3 text-teal-600" />
                                <span>Bodegas Autorizadas para Facturar:</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {(() => {
                                  const assignedIds =
                                    u.salesPermissions?.allowedWarehouseIds ||
                                    u.allowedWarehouseIds ||
                                    [];
                                  const matchedWhs = activeWarehouses.filter((w) =>
                                    assignedIds.includes(w.id)
                                  );
                                  if (matchedWhs.length === 0) {
                                    return (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200 flex items-center gap-1">
                                        <Boxes className="w-2.5 h-2.5 text-teal-600" />
                                        Todas las bodegas ({activeWarehouses.length})
                                      </span>
                                    );
                                  }
                                  return matchedWhs.map((wh) => (
                                    <span
                                      key={wh.id}
                                      className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-teal-100/90 text-teal-900 border border-teal-300 flex items-center gap-1"
                                    >
                                      <Boxes className="w-2.5 h-2.5 text-teal-700" />
                                      {wh.name}
                                    </span>
                                  ));
                                })()}
                              </div>
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="font-bold text-[10px] uppercase tracking-wider text-slate-400">
                              Seguridad en Facturación (POS):
                            </div>
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  u.salesPermissions?.canCancelSales
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {u.salesPermissions?.canCancelSales
                                  ? 'Anular ventas: Permitido'
                                  : '🔒 Anular ventas: Solo con clave Admin'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  u.salesPermissions?.canEditSales !== false
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {u.salesPermissions?.canEditSales !== false
                                  ? '✏️ Editar factura: Sí'
                                  : 'Editar factura: No'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  u.salesPermissions?.canViewCostsAndProfits
                                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {u.salesPermissions?.canViewCostsAndProfits
                                  ? 'Costos/Ganancias: Visibles'
                                  : '🔒 Costos/Ganancias: Ocultos'}
                              </span>
                              {u.salesPermissions?.isRouteCollector && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                                  🛵 Cobrador de Ruta (
                                  {u.salesPermissions?.routeCollectorScope === 'assigned'
                                    ? 'Solo su ruta'
                                    : 'Toda la cartera'}
                                  )
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenEditUser(u)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                      <span>Editar / Permisos</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUserToDelete(u)}
                      className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer"
                      title="Eliminar usuario"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Form: Create / Edit Collaborator */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh] animate-in fade-in zoom-in duration-200">
            {/* Modal Header */}
            <div className="p-3.5 sm:p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-lg text-white truncate">
                    {editingUser ? 'Editar Colaborador y Permisos' : 'Crear Nuevo Colaborador'}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                    Define credenciales y módulos autorizados para este usuario.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitUser} className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto scroll-container p-4 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-700 mb-1">
                      Nombre Completo del Empleado <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="ej. Carlos López"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-700 mb-1">
                      Nombre de Usuario (Para Login) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="ej. carlos2"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().trim())}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-700 mb-1">
                      Contraseña de Acceso / PIN{' '}
                      {(!editingUser || !isMaskedOrHashedPassword(editingUser.password)) && (
                        <span className="text-rose-500">*</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={!editingUser || !isMaskedOrHashedPassword(editingUser.password)}
                        placeholder={
                          editingUser && isMaskedOrHashedPassword(editingUser.password)
                            ? 'Dejar vacío para mantener la clave cifrada'
                            : 'ej. 1234 o clave'
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-700 mb-1">
                      Estado de la Cuenta
                    </label>
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsActive(true)}
                        className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          isActive
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Activo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsActive(false)}
                        className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          !isActive
                            ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <XCircle className="w-4 h-4 text-rose-600" />
                        <span>Bloqueado</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Module Permissions Checkboxes */}
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <label className="block font-black text-slate-900 text-xs sm:text-sm uppercase tracking-wide">
                        Permisos de Acceso a Pestañas y Módulos
                      </label>
                      <p className="text-xs text-slate-500">
                        Marca únicamente los paneles que este colaborador podrá abrir en la barra lateral.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-bold">
                      <button
                        type="button"
                        onClick={handleSelectAllTabs}
                        className="text-emerald-700 hover:underline cursor-pointer"
                      >
                        Marcar Todos
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={handleDeselectAllTabs}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        Solo Ventas
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {availableTabModules.map((mod) => {
                      const Icon = mod.icon;
                      const isChecked = allowedTabs.includes(mod.id);

                      return (
                        <label
                          key={mod.id}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 select-none ${
                            isChecked
                              ? 'bg-emerald-50/70 border-emerald-400 text-slate-900 shadow-2xs'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleTabPermission(mod.id)}
                            className="mt-1 rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer shrink-0"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 font-extrabold text-xs text-slate-900">
                              <Icon className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="truncate">{mod.label}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-medium leading-tight mt-0.5">
                              {mod.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {/* Price Checker Granular Permissions (Shown when 'price-checker' is enabled) */}
                  {allowedTabs.includes('price-checker') && (
                    <div className="mt-3 space-y-2.5">
                      <div className="p-3.5 rounded-2xl border border-teal-200 bg-teal-50/70 space-y-2">
                        <div className="flex items-start gap-2.5">
                          <Tag className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                              Visibilidad de Precio Costo en Consultar Precio
                            </h4>
                            <label className="mt-2 flex items-start gap-3 p-2.5 rounded-xl bg-white border border-teal-200 hover:border-teal-300 cursor-pointer transition-colors">
                              <input
                                type="checkbox"
                                checked={canViewPriceCheckerCost}
                                onChange={(e) => setCanViewPriceCheckerCost(e.target.checked)}
                                className="mt-0.5 rounded text-teal-600 focus:ring-teal-500 w-4 h-4 cursor-pointer shrink-0"
                              />
                              <div className="text-xs">
                                <span className="font-bold text-slate-900 block">
                                  Mostrar Precio Costo del artículo en Consultar Precio
                                </span>
                                <span className="text-[11px] text-slate-500 block mt-0.5">
                                  Si lo marcas, este usuario verá el <strong>Precio Costo</strong> junto al Precio de Contado al escanear o buscar un artículo. Si lo dejas desmarcado, solo verá el precio de venta.
                                </span>
                              </div>
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-2">
                        <div className="flex items-start gap-2.5">
                          <Calculator className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                              Calculadora de Crédito, Ganancias y Pase a POS (Verificador ≥ L. 4,000)
                            </h4>
                            {effectiveStoreCreditCalcEnabled ? (
                              <label className="mt-2 flex items-start gap-3 p-2.5 rounded-xl bg-white border border-amber-200 hover:border-amber-300 cursor-pointer transition-colors">
                                <input
                                  type="checkbox"
                                  checked={canUseCreditCalculator}
                                  onChange={(e) => setCanUseCreditCalculator(e.target.checked)}
                                  className="mt-0.5 rounded text-amber-600 focus:ring-amber-500 w-4 h-4 cursor-pointer shrink-0"
                                />
                                <div className="text-xs">
                                  <span className="font-bold text-slate-900 block">
                                    Permitir usar la Calculadora de Crédito, Ganancias y Enviar a POS
                                  </span>
                                  <span className="text-[11px] text-slate-500 block mt-0.5">
                                    Si lo marcas, este colaborador podrá ver precios al crédito desde L. 4,000, ver la ganancia respecto al costo y enviar cotizaciones directo al POS para facturar.
                                  </span>
                                </div>
                              </label>
                            ) : (
                              <p className="text-[11px] text-amber-900 bg-amber-100/80 border border-amber-200 rounded-xl px-3 py-2 mt-1.5 font-medium">
                                Herramienta deshabilitada para esta tienda desde el Panel de Configuración SaaS. Cuando el Administrador SaaS active este permiso para la tienda, podrás elegir aquí qué colaboradores pueden utilizarla.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Granular POS Billing Security Filters when 'sales' is enabled */}
                  {allowedTabs.includes('sales') && (
                    <div className="mt-4 p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-3">
                      <div className="flex items-start gap-2.5 border-b border-slate-800 pb-2.5">
                        <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-white">
                            Filtros y Permisos dentro de Ventas y Facturación (POS)
                          </h4>
                          <p className="text-[11px] text-slate-300 mt-0.5">
                            Por seguridad del negocio, evita que el colaborador anule ventas por su cuenta o vea tus costos y ganancias.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5">
                        {/* 1. Editar Ventas */}
                        <label className="flex items-start gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer transition-colors">
                          <input
                            type="checkbox"
                            checked={canEditSales}
                            onChange={(e) => setCanEditSales(e.target.checked)}
                            className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer shrink-0"
                          />
                          <div className="text-xs">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span>Permitir Editar Datos de Venta (Botón Editar Factura)</span>
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold border border-emerald-500/30">
                                Recomendado
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                              Permite corregir nombre del cliente, RTN, teléfono, método de pago o notas sin borrar la factura. (Si intenta rebajar el total o quitar productos, pedirá clave de Administrador).
                            </p>
                          </div>
                        </label>

                        {/* 2. Anular / Borrar Ventas */}
                        <label className="flex items-start gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer transition-colors">
                          <input
                            type="checkbox"
                            checked={canCancelSales}
                            onChange={(e) => setCanCancelSales(e.target.checked)}
                            className="mt-0.5 rounded text-amber-500 focus:ring-amber-500 w-4 h-4 cursor-pointer shrink-0"
                          />
                          <div className="text-xs">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span>Permitir Anular / Borrar Ventas sin clave de Administrador</span>
                              <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 text-[10px] font-extrabold border border-rose-500/30">
                                Riesgo si se activa
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                              Si lo dejas <strong>desmarcado (recomendado)</strong>, el colaborador NO podrá anular ventas por su cuenta; el sistema pedirá la contraseña del Administrador para autorizar la anulación.
                            </p>
                          </div>
                        </label>

                        {/* 3. Ver Costos y Ganancia Neta */}
                        <label className="flex items-start gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer transition-colors">
                          <input
                            type="checkbox"
                            checked={canViewCostsAndProfits}
                            onChange={(e) => setCanViewCostsAndProfits(e.target.checked)}
                            className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer shrink-0"
                          />
                          <div className="text-xs">
                            <div className="font-bold text-white">
                              Permitir ver Costos de Compra, Ganancia Neta y pestaña Gastos
                            </div>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                              Si lo dejas <strong>desmarcado (recomendado)</strong>, el colaborador solo verá precios de venta y totales facturados, ocultando tu margen de ganancia y costos.
                            </p>
                          </div>
                        </label>

                        {/* 4. Panel Exclusivo de Cobrador de Ruta (Cuentas por Cobrar) */}
                        <div
                          className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                            isRouteCollector
                              ? 'bg-amber-500/15 border-amber-400/70'
                              : 'bg-white/5 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          <label className="flex items-start gap-3 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isRouteCollector}
                              onChange={(e) => setIsRouteCollector(e.target.checked)}
                              className="mt-0.5 rounded text-amber-500 focus:ring-amber-500 w-4 h-4 cursor-pointer shrink-0"
                            />
                            <div className="text-xs flex-1">
                              <div className="font-extrabold text-amber-300 flex items-center gap-1.5 flex-wrap">
                                <span>🛵 Habilitar Panel Exclusivo de Cobrador de Ruta (Clientes por Cobrar)</span>
                                <span className="px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 text-[10px] font-black border border-amber-400/30">
                                  Cobrador de Ruta
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-300 mt-0.5">
                                Le activa un panel exclusivo de <strong>Cuentas por Cobrar / Ruta de Cobro</strong> donde podrá ver el saldo y abonos de los clientes en deuda, registrar abonos en ruta, recibir alertas cuando ya toque cobrar, programar el siguiente cobro y enviar alertas al Administrador.
                              </p>
                            </div>
                          </label>

                          {isRouteCollector && (
                            <div className="pl-7 pt-2 border-t border-amber-400/20 space-y-2">
                              <span className="block text-[11px] font-bold text-amber-200">
                                ¿Qué cuentas por cobrar podrá ver y gestionar este Cobrador de Ruta?
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRouteCollectorScope('all')}
                                  className={`p-2 rounded-lg border text-left text-[11px] transition-all cursor-pointer ${
                                    routeCollectorScope === 'all'
                                      ? 'bg-amber-500 text-slate-950 font-black border-amber-300'
                                      : 'bg-slate-900/60 text-slate-300 border-white/15 hover:bg-white/10 font-semibold'
                                  }`}
                                >
                                  <span className="block">📋 Todas las Deudas de la Tienda</span>
                                  <span className="text-[10px] opacity-85 block mt-0.5">
                                    Ve todos los clientes con saldo pendiente para cobrar en ruta
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRouteCollectorScope('assigned')}
                                  className={`p-2 rounded-lg border text-left text-[11px] transition-all cursor-pointer ${
                                    routeCollectorScope === 'assigned'
                                      ? 'bg-amber-500 text-slate-950 font-black border-amber-300'
                                      : 'bg-slate-900/60 text-slate-300 border-white/15 hover:bg-white/10 font-semibold'
                                  }`}
                                >
                                  <span className="block">🎯 Solo Deudas Asignadas a su Ruta</span>
                                  <span className="text-[10px] opacity-85 block mt-0.5">
                                    Solo ve los clientes que el Administrador le asigne a él
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Warehouse Billing Assignment Section (Shown when store has Warehouses module enabled) */}
                      {isWarehousesModuleEnabled && activeWarehouses.length > 0 && (
                        <div className="pt-3 border-t border-slate-800 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <Boxes className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                              <div>
                                <h5 className="text-xs sm:text-sm font-extrabold text-white">
                                  Bodegas Autorizadas para Facturar en Ventas (POS)
                                </h5>
                                <p className="text-[11px] text-slate-300 mt-0.5">
                                  Elige desde qué bodega(s) o sala(s) de venta puede facturar este colaborador.
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRestrictWarehouses(false);
                                  setAllowedWarehouseIds(activeWarehouses.map((w) => w.id));
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition-all cursor-pointer ${
                                  !restrictWarehouses
                                    ? 'bg-teal-500 text-slate-950 border-teal-400 shadow-xs'
                                    : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                                }`}
                              >
                                Todas ({activeWarehouses.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRestrictWarehouses(true);
                                  if (allowedWarehouseIds.length === 0) {
                                    const mainWh =
                                      activeWarehouses.find((w) => w.isMainSalesFloor) ||
                                      activeWarehouses[0];
                                    if (mainWh) setAllowedWarehouseIds([mainWh.id]);
                                  }
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition-all cursor-pointer ${
                                  restrictWarehouses
                                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                                    : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                                }`}
                              >
                                Asignar Específicas
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {activeWarehouses.map((wh) => {
                              const isWhChecked =
                                !restrictWarehouses || allowedWarehouseIds.includes(wh.id);
                              return (
                                <label
                                  key={wh.id}
                                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 select-none ${
                                    isWhChecked
                                      ? 'bg-teal-500/15 border-teal-400/70 text-white'
                                      : 'bg-white/5 border-white/10 text-slate-400 hover:bg-white/10'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isWhChecked}
                                    onChange={() => {
                                      if (!restrictWarehouses) {
                                        // Switching from "Todas" to selecting this specific warehouse
                                        setRestrictWarehouses(true);
                                        setAllowedWarehouseIds([wh.id]);
                                      } else {
                                        handleToggleWarehousePermission(wh.id);
                                      }
                                    }}
                                    className="mt-0.5 rounded text-teal-500 focus:ring-teal-500 w-4 h-4 cursor-pointer shrink-0"
                                  />
                                  <div className="min-w-0 flex-1 text-xs">
                                    <div className="font-extrabold flex items-center gap-1.5 flex-wrap">
                                      <span className="truncate">{wh.name}</span>
                                      {wh.isMainSalesFloor && (
                                        <span className="px-1.5 py-0.2 rounded bg-teal-400/20 text-teal-300 text-[9px] font-black border border-teal-400/30">
                                          Principal
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-300 font-mono truncate mt-0.5">
                                      Código: {wh.code}
                                      {wh.address ? ` • ${wh.address}` : ''}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>

                          <div className="text-[11px] text-teal-200/90 bg-teal-950/60 border border-teal-800/70 px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                            <span>
                              {!restrictWarehouses ? (
                                <>
                                  ✅ El colaborador podrá facturar desde <strong>cualquiera de las {activeWarehouses.length} bodegas</strong> de la tienda.
                                </>
                              ) : (
                                <>
                                  🔒 El colaborador <strong>solo podrá facturar</strong> desde{' '}
                                  <strong>
                                    {allowedWarehouseIds.length}{' '}
                                    {allowedWarehouseIds.length === 1 ? 'bodega asignada' : 'bodegas asignadas'}
                                  </strong>
                                  .
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Submit Buttons Footer */}
              <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>{editingUser ? 'Guardar Cambios' : 'Registrar Colaborador'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Dialog */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 space-y-4 border border-slate-200 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-extrabold text-lg text-slate-900">¿Eliminar Colaborador?</h3>
              <p className="text-xs text-slate-500">
                ¿Estás seguro de eliminar el perfil de <strong className="text-slate-800">{userToDelete.name}</strong> (@{userToDelete.username})? Ya no podrá ingresar al sistema.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md"
              >
                Sí, Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
