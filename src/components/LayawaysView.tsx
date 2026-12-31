import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Plus,
  Search,
  DollarSign,
  FileText,
  Printer,
  Download,
  MessageCircle,
  PackageCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Trash2,
  Calendar,
  Clock,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  PenTool,
  Eraser,
  Package,
  Ban,
} from 'lucide-react';
import {
  LayawayContractData,
  LayawayItem,
  LayawayPaymentFrequency,
  LayawayPaymentRecord,
  LayawayRecord,
  POSFinanceStoreData,
  PrinterPaperFormat,
  Product,
  StoreSettings,
  UserSession,
} from '../types';
import {
  LAYAWAY_LEGAL_CLAUSES,
  addFrequencyToIsoDate,
  buildLayawayContractHtml,
  buildLayawaySchedule,
  buildLayawayTicketHtml,
  buildLayawayWhatsAppUrl,
  computeNextUnpaidDueDate,
  downloadLayawayContractPdf,
  formatCurrencyL,
  formatShortDate,
  getFrequencyLabel,
  getLayawayStatusBadge,
  getPaymentMethodLabel,
  isLayawayOverdue,
  toIsoDateInput,
} from '../utils/layawayContractService';
import { printHtmlDocument } from '../utils/printPdfService';
import { sanitizePrintHtml } from '../utils/htmlSanitizer';

interface LayawaysTabProps {
  inventory: Product[];
  storeSettings: StoreSettings;
  userSession?: UserSession | null;
  posFinanceData?: POSFinanceStoreData;
  onSavePOSFinanceData?: (updated: POSFinanceStoreData) => Promise<void>;
  onSaveProduct?: (product: Product, oldCode?: string) => Promise<void>;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

type LayawayFilter = 'all' | 'active' | 'overdue' | 'paid' | 'delivered' | 'cancelled_forfeited';

interface SignaturePadProps {
  title: string;
  signerName: string;
  initialDataUrl?: string;
  onCancel: () => void;
  onSave: (dataUrl: string) => void;
}

const LayawaySignaturePadModal: React.FC<SignaturePadProps> = ({
  title,
  signerName,
  initialDataUrl,
  onCancel,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(Boolean(initialDataUrl));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0f172a';
    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = initialDataUrl;
    }
  }, [initialDataUrl]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    drawingRef.current = true;
    lastRef.current = pt;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    setHasInk(true);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastRef.current.x, lastRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastRef.current = pt;
  };

  const handleUp = () => {
    drawingRef.current = false;
    lastRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  return (
    <div className="fixed inset-0 z-[10050] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h4 className="text-sm font-black">{title}</h4>
            <p className="text-[11px] text-slate-300">{signerName}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-xs text-slate-500">
            Dibuja tu firma con el dedo o el mouse dentro del recuadro:
          </p>
          <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={520}
              height={190}
              onPointerDown={handleDown}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
              className="w-full h-[170px] touch-none cursor-crosshair block bg-white"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleClear}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              Limpiar
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!hasInk}
                onClick={() => {
                  const dataUrl = canvasRef.current?.toDataURL('image/png') || '';
                  if (dataUrl) onSave(dataUrl);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Guardar Firma
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const LayawaysTab: React.FC<LayawaysTabProps> = ({
  inventory,
  storeSettings,
  userSession,
  posFinanceData,
  onSavePOSFinanceData,
  onSaveProduct,
  showToast,
}) => {
  const layaways = useMemo<LayawayRecord[]>(
    () => (posFinanceData?.layaways || []).slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)),
    [posFinanceData?.layaways]
  );

  const [filterStatus, setFilterStatus] = useState<LayawayFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Create Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [selectedItems, setSelectedItems] = useState<LayawayItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerIdentity, setCustomerIdentity] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [initialDepositInput, setInitialDepositInput] = useState('');
  const [initialPayMethod, setInitialPayMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [frequency, setFrequency] = useState<LayawayPaymentFrequency>('biweekly');
  const [installmentsCount, setInstallmentsCount] = useState('4');
  const [startDate, setStartDate] = useState(() => toIsoDateInput(new Date()));
  const [graceDaysInput, setGraceDaysInput] = useState('7');
  const [reserveStock, setReserveStock] = useState(true);
  const [layawayNotes, setLayawayNotes] = useState('');
  const [acceptedClause, setAcceptedClause] = useState(false);

  // Payment Modal state
  const [paymentTarget, setPaymentTarget] = useState<LayawayRecord | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [payNotes, setPayNotes] = useState('');

  // Contract Preview Modal state
  const [contractTarget, setContractTarget] = useState<LayawayRecord | null>(null);
  const [signingRole, setSigningRole] = useState<'customer' | 'store' | null>(null);

  // Ticket Preview Modal state
  const [ticketModalData, setTicketModalData] = useState<{
    layaway: LayawayRecord;
    payment?: LayawayPaymentRecord;
  } | null>(null);
  const [ticketFormat, setTicketFormat] = useState<PrinterPaperFormat>('80mm');

  // Delivery / Cancel Modals
  const [deliverTarget, setDeliverTarget] = useState<LayawayRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LayawayRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('Vencimiento del plazo pactado / incumplimiento de pago');
  const [restoreStockOnCancel, setRestoreStockOnCancel] = useState(true);

  const persistLayaways = async (nextList: LayawayRecord[]) => {
    if (!onSavePOSFinanceData) {
      throw new Error('No se encontró el servicio de guardado de datos.');
    }
    const base: POSFinanceStoreData = posFinanceData || {
      companyId: storeSettings.companyId || 'gosen',
      shifts: [],
      expenses: [],
      updatedAt: Date.now(),
    };
    await onSavePOSFinanceData({
      ...base,
      layaways: nextList,
      updatedAt: Date.now(),
    });
  };

  const generateNextLayawayNumber = () => {
    const maxNum = layaways.reduce((max, item) => {
      const m = String(item.layawayNumber || '').match(/(\d+)$/);
      return m ? Math.max(max, parseInt(m[1], 10)) : max;
    }, 0);
    return `APT-${String(maxNum + 1).padStart(4, '0')}`;
  };

  const generateNextReceiptNumber = (layawayNumber: string, paymentCount: number) =>
    `${layawayNumber}-C${String(paymentCount + 1).padStart(2, '0')}`;

  // KPIs
  const kpis = useMemo(() => {
    let activeCount = 0;
    let overdueCount = 0;
    let readyCount = 0;
    let collectedTotal = 0;
    let pendingBalanceTotal = 0;

    layaways.forEach((l) => {
      collectedTotal += Number(l.amountPaid) || 0;
      if (l.status === 'active') {
        activeCount += 1;
        pendingBalanceTotal += Number(l.balanceDue) || 0;
        if (isLayawayOverdue(l)) overdueCount += 1;
      } else if (l.status === 'paid') {
        readyCount += 1;
      }
    });

    return {
      activeCount,
      overdueCount,
      readyCount,
      collectedTotal,
      pendingBalanceTotal,
    };
  }, [layaways]);

  const filteredLayaways = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return layaways.filter((l) => {
      if (filterStatus === 'active' && l.status !== 'active') return false;
      if (filterStatus === 'overdue' && !isLayawayOverdue(l)) return false;
      if (filterStatus === 'paid' && l.status !== 'paid') return false;
      if (filterStatus === 'delivered' && l.status !== 'delivered') return false;
      if (filterStatus === 'cancelled_forfeited' && l.status !== 'cancelled_forfeited') return false;

      if (!q) return true;
      const inItems = l.items.some(
        (it) =>
          it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q)
      );
      return (
        l.layawayNumber.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        (l.customerIdentity || '').toLowerCase().includes(q) ||
        (l.customerPhone || '').toLowerCase().includes(q) ||
        inItems
      );
    });
  }, [layaways, filterStatus, searchQuery]);

  // Create form derived calculations
  const createTotals = useMemo(() => {
    const total = Number(
      selectedItems.reduce((sum, it) => sum + (Number(it.subtotal) || 0), 0).toFixed(2)
    );
    const deposit = Math.max(0, Math.min(total, Number(initialDepositInput) || 0));
    const balance = Math.max(0, Number((total - deposit).toFixed(2)));
    const count = Math.max(1, Math.min(36, parseInt(installmentsCount, 10) || 1));
    const quota = count > 0 ? Number((balance / count).toFixed(2)) : 0;
    const dueDate = addFrequencyToIsoDate(startDate, frequency, count);
    const schedule = buildLayawaySchedule({
      startDate,
      frequency,
      numberOfInstallments: count,
      totalAmount: total,
      initialDeposit: deposit,
      amountPaidSoFar: deposit,
    });
    return { total, deposit, balance, count, quota, dueDate, schedule };
  }, [selectedItems, initialDepositInput, installmentsCount, startDate, frequency]);

  const matchingInventory = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return inventory
      .filter((p) => {
        if (!q) return true;
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [inventory, productSearch]);

  const addProductToLayaway = (prod: Product) => {
    const effectivePrice = Math.max(
      0,
      (Number(prod.price) || 0) - Math.min(Number(prod.price) || 0, Math.max(0, Number(prod.discount) || 0))
    );
    setSelectedItems((prev) => {
      const existing = prev.find((it) => it.productId === prod.id);
      if (existing) {
        const nextQty = existing.quantity + 1;
        return prev.map((it) =>
          it.productId === prod.id
            ? { ...it, quantity: nextQty, subtotal: Number((nextQty * it.price).toFixed(2)) }
            : it
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          code: prod.code,
          name: prod.name,
          category: prod.category,
          size: prod.size,
          selectedColor: prod.color,
          price: effectivePrice,
          cost: Number(prod.cost) || 0,
          quantity: 1,
          subtotal: effectivePrice,
          img: prod.img,
        },
      ];
    });
  };

  const resetCreateForm = () => {
    setProductSearch('');
    setSelectedItems([]);
    setCustomerName('');
    setCustomerIdentity('');
    setCustomerPhone('');
    setCustomerAddress('');
    setInitialDepositInput('');
    setInitialPayMethod('cash');
    setFrequency('biweekly');
    setInstallmentsCount('4');
    setStartDate(toIsoDateInput(new Date()));
    setGraceDaysInput('7');
    setReserveStock(true);
    setLayawayNotes('');
    setAcceptedClause(false);
  };

  const handleCreateLayaway = async () => {
    if (selectedItems.length === 0) {
      showToast('Agrega al menos un artículo para apartar.', 'warning');
      return;
    }
    if (!customerName.trim()) {
      showToast('Ingresa el nombre completo del cliente.', 'warning');
      return;
    }
    if (!customerIdentity.trim()) {
      showToast('Ingresa el número de identidad / DNI del cliente para el contrato.', 'warning');
      return;
    }
    if (createTotals.deposit <= 0) {
      showToast('Ingresa una prima / abono inicial mayor a L 0.00.', 'warning');
      return;
    }
    if (!acceptedClause) {
      showToast('Debes confirmar que el cliente aceptó la cláusula de no devolución.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const nowMs = Date.now();
      const dateStr = new Date(nowMs).toLocaleString('es-HN');
      const layawayNumber = generateNextLayawayNumber();
      const actor = userSession?.userName || 'Administrador';
      const graceDays = Math.max(0, Math.min(60, parseInt(graceDaysInput, 10) || 0));

      const initialPayment: LayawayPaymentRecord = {
        id: `lpay_${nowMs}`,
        receiptNumber: generateNextReceiptNumber(layawayNumber, 0),
        amount: createTotals.deposit,
        paymentMethod: initialPayMethod,
        timestamp: nowMs,
        date: dateStr,
        receivedBy: actor,
        isInitialDeposit: true,
        previousBalance: createTotals.total,
        newBalance: createTotals.balance,
        notes: 'Prima / abono inicial de apertura de apartado',
      };

      const isAlreadyPaid = createTotals.balance <= 0.01;
      const contract: LayawayContractData = {
        storeName: storeSettings.storeName || 'Tienda',
        storeRtn: storeSettings.storeRtn,
        storePhone: storeSettings.phone,
        storeAddress: storeSettings.address,
        customerName: customerName.trim(),
        customerIdentity: customerIdentity.trim(),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        signLocation: storeSettings.address || 'Honduras',
        signDate: formatShortDate(nowMs),
        graceDays,
        customNotes: layawayNotes.trim() || undefined,
        acceptedNonRefundableClause: true,
        updatedAt: nowMs,
      };

      const nextPaymentDate =
        !isAlreadyPaid && createTotals.schedule.length > 0
          ? createTotals.schedule[0].dueDate
          : createTotals.dueDate;

      const newRecord: LayawayRecord = {
        id: `lay_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        companyId: storeSettings.companyId || 'gosen',
        layawayNumber,
        timestamp: nowMs,
        date: dateStr,
        items: selectedItems,
        totalItems: selectedItems.reduce((s, it) => s + it.quantity, 0),
        totalAmount: createTotals.total,
        initialDeposit: createTotals.deposit,
        amountPaid: createTotals.deposit,
        balanceDue: createTotals.balance,
        frequency,
        numberOfInstallments: createTotals.count,
        installmentAmount: createTotals.quota,
        startDate,
        dueDate: createTotals.dueDate,
        nextPaymentDate,
        graceDays,
        reserveStock,
        stockDeducted: false,
        payments: [initialPayment],
        customerName: customerName.trim(),
        customerIdentity: customerIdentity.trim(),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        status: isAlreadyPaid ? 'paid' : 'active',
        notes: layawayNotes.trim() || undefined,
        createdBy: actor,
        contract,
        updatedAt: nowMs,
      };

      // Reserve inventory stock when enabled
      if (reserveStock && onSaveProduct) {
        let deductedAny = false;
        for (const item of selectedItems) {
          const liveProd = inventory.find((p) => p.id === item.productId || p.code === item.code);
          if (liveProd) {
            const nextStock = Math.max(0, (Number(liveProd.stock) || 0) - item.quantity);
            await onSaveProduct({ ...liveProd, stock: nextStock, updatedAt: nowMs });
            deductedAny = true;
          }
        }
        newRecord.stockDeducted = deductedAny;
      }

      await persistLayaways([newRecord, ...layaways]);
      showToast(`Apartado ${layawayNumber} creado correctamente.`, 'success');
      setShowCreateModal(false);
      resetCreateForm();
      setContractTarget(newRecord);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`No se pudo crear el apartado: ${msg}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!paymentTarget) return;
    const amount = Number(payAmountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Ingresa un monto de abono válido mayor a L 0.00.', 'warning');
      return;
    }
    if (amount > paymentTarget.balanceDue + 0.05) {
      showToast('El abono supera el saldo pendiente del apartado.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const applied = Math.min(amount, paymentTarget.balanceDue);
      const nowMs = Date.now();
      const dateStr = new Date(nowMs).toLocaleString('es-HN');
      const prevBal = paymentTarget.balanceDue;
      const newBal = Math.max(0, Number((prevBal - applied).toFixed(2)));
      const newPaid = Number((paymentTarget.amountPaid + applied).toFixed(2));
      const newPayment: LayawayPaymentRecord = {
        id: `lpay_${nowMs}`,
        receiptNumber: generateNextReceiptNumber(
          paymentTarget.layawayNumber,
          paymentTarget.payments.length
        ),
        amount: applied,
        paymentMethod: payMethod,
        timestamp: nowMs,
        date: dateStr,
        receivedBy: userSession?.userName || 'Administrador',
        previousBalance: prevBal,
        newBalance: newBal,
        notes: payNotes.trim() || undefined,
      };

      const isFullyPaid = newBal <= 0.01;
      const updated: LayawayRecord = {
        ...paymentTarget,
        amountPaid: newPaid,
        balanceDue: isFullyPaid ? 0 : newBal,
        status: isFullyPaid ? 'paid' : 'active',
        payments: [...paymentTarget.payments, newPayment],
        updatedAt: nowMs,
      };
      updated.nextPaymentDate = computeNextUnpaidDueDate(updated);

      const nextList = layaways.map((l) => (l.id === updated.id ? updated : l));
      await persistLayaways(nextList);
      showToast(
        isFullyPaid
          ? `¡Apartado ${updated.layawayNumber} cancelado al 100%! Ya puedes entregar el artículo.`
          : `Abono registrado en ${updated.layawayNumber}. Saldo restante: ${formatCurrencyL(
              updated.balanceDue
            )}`,
        'success'
      );
      setPaymentTarget(null);
      setPayAmountInput('');
      setPayNotes('');
      setTicketModalData({ layaway: updated, payment: newPayment });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Error al registrar abono: ${msg}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!deliverTarget) return;
    setIsSaving(true);
    try {
      const nowMs = Date.now();
      const updated: LayawayRecord = {
        ...deliverTarget,
        status: 'delivered',
        deliveredAt: nowMs,
        deliveredDate: new Date(nowMs).toLocaleString('es-HN'),
        deliveredBy: userSession?.userName || 'Administrador',
        updatedAt: nowMs,
      };
      await persistLayaways(layaways.map((l) => (l.id === updated.id ? updated : l)));
      showToast(`Artículo entregado — Apartado ${updated.layawayNumber} finalizado.`, 'success');
      setDeliverTarget(null);
      setTicketModalData({ layaway: updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`No se pudo registrar la entrega: ${msg}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsSaving(true);
    try {
      const nowMs = Date.now();
      let restored = Boolean(cancelTarget.stockRestored);
      if (restoreStockOnCancel && cancelTarget.stockDeducted && !restored && onSaveProduct) {
        for (const item of cancelTarget.items) {
          const liveProd = inventory.find((p) => p.id === item.productId || p.code === item.code);
          if (liveProd) {
            await onSaveProduct({
              ...liveProd,
              stock: (Number(liveProd.stock) || 0) + item.quantity,
              updatedAt: nowMs,
            });
          }
        }
        restored = true;
      }

      const updated: LayawayRecord = {
        ...cancelTarget,
        status: 'cancelled_forfeited',
        cancelledAt: nowMs,
        cancelledDate: new Date(nowMs).toLocaleString('es-HN'),
        cancelledBy: userSession?.userName || 'Administrador',
        cancelledReason: cancelReason.trim() || 'Incumplimiento del plazo de pago',
        stockRestored: restored,
        updatedAt: nowMs,
      };
      await persistLayaways(layaways.map((l) => (l.id === updated.id ? updated : l)));
      showToast(
        `Apartado ${updated.layawayNumber} cancelado. Dinero abonado retenido según Cláusula Cuarta.`,
        'warning'
      );
      setCancelTarget(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`No se pudo cancelar el apartado: ${msg}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSignature = async (role: 'customer' | 'store', dataUrl: string) => {
    if (!contractTarget) return;
    const nowMs = Date.now();
    const dateLabel = new Date(nowMs).toLocaleString('es-HN');
    const baseContract: LayawayContractData = contractTarget.contract || {
      storeName: storeSettings.storeName || 'Tienda',
      storeRtn: storeSettings.storeRtn,
      storePhone: storeSettings.phone,
      storeAddress: storeSettings.address,
      customerName: contractTarget.customerName,
      customerIdentity: contractTarget.customerIdentity,
      customerPhone: contractTarget.customerPhone,
      customerAddress: contractTarget.customerAddress,
      signLocation: storeSettings.address || 'Honduras',
      signDate: formatShortDate(contractTarget.timestamp),
      graceDays: contractTarget.graceDays,
      acceptedNonRefundableClause: true,
    };

    const updatedContract: LayawayContractData =
      role === 'customer'
        ? {
            ...baseContract,
            customerSignatureDataUrl: dataUrl,
            customerSignedAt: dateLabel,
            updatedAt: nowMs,
          }
        : {
            ...baseContract,
            storeSignatureDataUrl: dataUrl,
            storeSignedAt: dateLabel,
            updatedAt: nowMs,
          };

    const updated: LayawayRecord = {
      ...contractTarget,
      contract: updatedContract,
      updatedAt: nowMs,
    };
    try {
      await persistLayaways(layaways.map((l) => (l.id === updated.id ? updated : l)));
      setContractTarget(updated);
      setSigningRole(null);
      showToast(
        role === 'customer' ? 'Firma del cliente guardada.' : 'Firma del establecimiento guardada.',
        'success'
      );
    } catch {
      showToast('No se pudo guardar la firma.', 'error');
    }
  };

  const contractPreviewHtml = useMemo(() => {
    if (!contractTarget) return '';
    return sanitizePrintHtml(buildLayawayContractHtml(contractTarget, storeSettings));
  }, [contractTarget, storeSettings]);

  const ticketPreviewHtml = useMemo(() => {
    if (!ticketModalData) return '';
    return sanitizePrintHtml(
      buildLayawayTicketHtml(
        ticketModalData.layaway,
        storeSettings,
        ticketModalData.payment,
        ticketFormat
      )
    );
  }, [ticketModalData, storeSettings, ticketFormat]);

  return (
    <div className="flex-1 min-h-0 w-full overflow-y-auto scroll-container bg-slate-100/70 dark:bg-slate-950 p-3 sm:p-5 lg:p-6 pb-24">
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* Header */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <BookmarkCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                Sistema de Apartados
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pagos semanales, quincenales o mensuales con entrega al 100%, ticket térmico y contrato legal de no devolución.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setShowCreateModal(true);
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 active:scale-95 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Apartado</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
              Activos en Pagos
            </p>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
              {kpis.activeCount}
            </p>
            {kpis.overdueCount > 0 && (
              <p className="text-[11px] font-bold text-amber-600 mt-0.5">
                {kpis.overdueCount} vencido(s)
              </p>
            )}
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
              Total Recaudado
            </p>
            <p className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums truncate">
              {formatCurrencyL(kpis.collectedTotal)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Primas y cuotas cobradas</p>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
              Saldo por Cobrar
            </p>
            <p className="text-xl sm:text-2xl font-black text-amber-700 dark:text-amber-400 mt-1 tabular-nums truncate">
              {formatCurrencyL(kpis.pendingBalanceTotal)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">En apartados activos</p>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Listos para Entregar
            </p>
            <p className="text-2xl font-black text-indigo-700 dark:text-indigo-400 mt-1 tabular-nums">
              {kpis.readyCount}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Pagados al 100%</p>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto scroll-smooth pb-0.5 [scrollbar-width:thin]">
            {(
              [
                { id: 'all', label: `Todos (${layaways.length})` },
                { id: 'active', label: `Activos (${kpis.activeCount})` },
                { id: 'overdue', label: `Vencidos (${kpis.overdueCount})` },
                { id: 'paid', label: `Listos (${kpis.readyCount})` },
                {
                  id: 'delivered',
                  label: `Entregados (${layaways.filter((l) => l.status === 'delivered').length})`,
                },
                {
                  id: 'cancelled_forfeited',
                  label: `Cancelados (${
                    layaways.filter((l) => l.status === 'cancelled_forfeited').length
                  })`,
                },
              ] as Array<{ id: LayawayFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterStatus(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  filterStatus === f.id
                    ? 'bg-violet-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar cliente, DNI, APT o artículo..."
              className="w-full pl-9 pr-3 py-2 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/30"
            />
          </div>
        </div>

        {/* Layaways List */}
        {filteredLayaways.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 p-12 text-center">
            <BookmarkCheck className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              No hay apartados en esta vista
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Crea un nuevo apartado con plan semanal, quincenal o mensual y su contrato legal.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {filteredLayaways.map((layaway) => {
              const badge = getLayawayStatusBadge(layaway);
              const progressPct =
                layaway.totalAmount > 0
                  ? Math.min(100, (layaway.amountPaid / layaway.totalAmount) * 100)
                  : 0;
              const isExpanded = expandedHistoryId === layaway.id;
              const canDeliver = layaway.status === 'paid' && layaway.balanceDue <= 0.01;

              return (
                <div
                  key={layaway.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col"
                >
                  <div className="p-4 space-y-3">
                    {/* Top Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-slate-900 text-white">
                            {layaway.layawayNumber}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 px-2 py-0.5 rounded-lg">
                            {getFrequencyLabel(layaway.frequency)}
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-1.5">
                          {layaway.customerName}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          DNI: <strong>{layaway.customerIdentity || 'N/A'}</strong>
                          {layaway.customerPhone ? ` · Tel: ${layaway.customerPhone}` : ''}
                        </p>
                      </div>

                      <div className="text-right tabular-nums">
                        <p className="text-[10px] font-bold uppercase text-slate-400">
                          Saldo Pendiente
                        </p>
                        <p
                          className={`text-lg font-black ${
                            layaway.balanceDue <= 0.01
                              ? 'text-emerald-600'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {formatCurrencyL(layaway.balanceDue)}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          de {formatCurrencyL(layaway.totalAmount)}
                        </p>
                      </div>
                    </div>

                    {/* Items preview */}
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1">
                      {layaway.items.map((it) => (
                        <div
                          key={`${layaway.id}_${it.productId}`}
                          className="flex items-center justify-between text-xs gap-2"
                        >
                          <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                            {it.quantity}x {it.name}{' '}
                            <span className="text-slate-400 font-mono text-[10px]">
                              ({it.code})
                            </span>
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100 shrink-0 tabular-nums">
                            {formatCurrencyL(it.subtotal)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Progress bar */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold mb-1 tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Pagado: {formatCurrencyL(layaway.amountPaid)} ({progressPct.toFixed(0)}%)
                        </span>
                        <span className="text-slate-500 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Límite: {formatShortDate(layaway.dueDate)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            layaway.status === 'cancelled_forfeited'
                              ? 'bg-rose-500'
                              : layaway.balanceDue <= 0.01
                              ? 'bg-emerald-500'
                              : 'bg-violet-600'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      {layaway.status === 'active' && (
                        <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 text-violet-500" />
                          <span>
                            Próxima cuota:{' '}
                            <strong>{formatShortDate(layaway.nextPaymentDate)}</strong> ·{' '}
                            {formatCurrencyL(layaway.installmentAmount)} ({layaway.numberOfInstallments}{' '}
                            cuotas {getFrequencyLabel(layaway.frequency).toLowerCase()})
                          </span>
                        </p>
                      )}
                      {layaway.status === 'delivered' && (
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                          ✅ Entregado el {layaway.deliveredDate} por {layaway.deliveredBy}
                        </p>
                      )}
                      {layaway.status === 'cancelled_forfeited' && (
                        <p className="text-[11px] font-bold text-rose-600 mt-1">
                          ⛔ Cancelado ({layaway.cancelledDate}). Dinero retenido según Cláusula Cuarta.
                        </p>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {layaway.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentTarget(layaway);
                            const suggested = Math.min(
                              layaway.balanceDue,
                              layaway.installmentAmount > 0
                                ? layaway.installmentAmount
                                : layaway.balanceDue
                            );
                            setPayAmountInput(suggested.toFixed(2));
                            setPayMethod('cash');
                            setPayNotes('');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          Registrar Abono
                        </button>
                      )}

                      {canDeliver && (
                        <button
                          type="button"
                          onClick={() => setDeliverTarget(layaway)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Entregar Artículo
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setContractTarget(layaway)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Contrato
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setTicketModalData({
                            layaway,
                            payment: layaway.payments[layaway.payments.length - 1],
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Ticket
                      </button>

                      <a
                        href={buildLayawayWhatsAppUrl(
                          layaway,
                          storeSettings,
                          layaway.payments[layaway.payments.length - 1]
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>

                      {layaway.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(layaway);
                            setRestoreStockOnCancel(Boolean(layaway.stockDeducted));
                          }}
                          className="ml-auto px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancelar
                        </button>
                      )}
                    </div>

                    {/* Payments History Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryId(isExpanded ? null : layaway.id)
                      }
                      className="w-full flex items-center justify-between text-[11px] font-bold text-slate-500 hover:text-slate-800 pt-1 cursor-pointer"
                    >
                      <span>Historial de abonos ({layaway.payments.length})</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="space-y-1.5 pt-1 border-t border-dashed border-slate-200 dark:border-slate-700">
                        {layaway.payments.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                {p.receiptNumber}
                              </span>{' '}
                              <span className="text-slate-500">
                                · {p.isInitialDeposit ? 'Prima' : 'Abono'} (
                                {getPaymentMethodLabel(p.paymentMethod)}) · {p.date}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formatCurrencyL(p.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setTicketModalData({ layaway, payment: p })}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                title="Reimprimir ticket de este pago"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== MODAL: NUEVO APARTADO ==================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[9990] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-4xl max-h-[94vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-violet-700 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="w-5 h-5" />
                <div>
                  <h3 className="text-sm sm:text-base font-black">Crear Nuevo Apartado</h3>
                  <p className="text-[11px] text-violet-200">
                    Configura el artículo, plan de pagos y contrato legal de no devolución.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg hover:bg-violet-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* 1. Product Picker */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                    1. Seleccionar Artículo(s)
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Buscar por nombre o código..."
                      className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {matchingInventory.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addProductToLayaway(p)}
                        className="w-full text-left px-3 py-2 hover:bg-violet-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {p.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {p.code} · Stock: {p.stock}
                          </p>
                        </div>
                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          {formatCurrencyL(
                            Math.max(0, (Number(p.price) || 0) - (Number(p.discount) || 0))
                          )}
                        </span>
                      </button>
                    ))}
                    {matchingInventory.length === 0 && (
                      <div className="p-4 text-center text-xs text-slate-400">
                        Sin resultados
                      </div>
                    )}
                  </div>
                </div>

                {/* Selected Items */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                      Artículos Apartados ({selectedItems.length})
                    </label>
                    <span className="text-sm font-black text-violet-700 dark:text-violet-400 tabular-nums">
                      Total: {formatCurrencyL(createTotals.total)}
                    </span>
                  </div>
                  <div className="min-h-[120px] max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl p-2 space-y-1.5 bg-slate-50/70 dark:bg-slate-800/40">
                    {selectedItems.length === 0 ? (
                      <div className="h-28 flex flex-col items-center justify-center text-slate-400 text-xs">
                        <Package className="w-6 h-6 mb-1 opacity-40" />
                        Toca un artículo de la izquierda
                      </div>
                    ) : (
                      selectedItems.map((it) => (
                        <div
                          key={it.productId}
                          className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold truncate">{it.name}</p>
                            <p className="text-[10px] text-slate-400 tabular-nums">
                              {formatCurrencyL(it.price)} c/u
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedItems((prev) =>
                                  prev
                                    .map((x) =>
                                      x.productId === it.productId
                                        ? {
                                            ...x,
                                            quantity: x.quantity - 1,
                                            subtotal: Number(((x.quantity - 1) * x.price).toFixed(2)),
                                          }
                                        : x
                                    )
                                    .filter((x) => x.quantity > 0)
                                )
                              }
                              className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 font-black cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-5 text-center font-black tabular-nums">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedItems((prev) =>
                                  prev.map((x) =>
                                    x.productId === it.productId
                                      ? {
                                          ...x,
                                          quantity: x.quantity + 1,
                                          subtotal: Number(((x.quantity + 1) * x.price).toFixed(2)),
                                        }
                                      : x
                                  )
                                )
                              }
                              className="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 font-black cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedItems((prev) =>
                                  prev.filter((x) => x.productId !== it.productId)
                                )
                              }
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reserveStock}
                      onChange={(e) => setReserveStock(e.target.checked)}
                      className="w-4 h-4 rounded text-violet-600"
                    />
                    Descontar del inventario ahora para reservarlo exclusivamente al cliente
                  </label>
                </div>
              </div>

              {/* 2. Customer Data */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                  2. Datos del Cliente (para el Contrato Legal)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nombre completo *"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={customerIdentity}
                    onChange={(e) => setCustomerIdentity(e.target.value)}
                    placeholder="Identidad / DNI *"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Teléfono / WhatsApp"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="Dirección"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* 3. Payment Plan */}
              <div className="space-y-3">
                <label className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                  3. Plan de Pagos (Semanal, Quincenal o Mensual)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      Prima / Abono Hoy (L) *
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={initialDepositInput}
                      onChange={(e) => setInitialDepositInput(e.target.value)}
                      placeholder="Ej. 500"
                      className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      Método Prima
                    </span>
                    <select
                      value={initialPayMethod}
                      onChange={(e) =>
                        setInitialPayMethod(e.target.value as 'cash' | 'transfer' | 'card')
                      }
                      className="w-full px-2.5 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="cash">Efectivo</option>
                      <option value="transfer">Transferencia</option>
                      <option value="card">Tarjeta</option>
                    </select>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      Frecuencia
                    </span>
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as LayawayPaymentFrequency)}
                      className="w-full px-2.5 py-2 text-xs font-bold rounded-xl border border-violet-300 bg-violet-50 text-violet-900"
                    >
                      <option value="weekly">Semanal</option>
                      <option value="biweekly">Quincenal</option>
                      <option value="monthly">Mensual</option>
                    </select>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      N° Cuotas
                    </span>
                    <input
                      type="number"
                      min="1"
                      max="36"
                      value={installmentsCount}
                      onChange={(e) => setInstallmentsCount(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      Fecha Inicio
                    </span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 block mb-1">
                      Días de Gracia
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={graceDaysInput}
                      onChange={(e) => setGraceDaysInput(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                </div>

                {/* Live summary */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-400 block text-[10px] font-bold">TOTAL</span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatCurrencyL(createTotals.total)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] font-bold">SALDO RESTANTE</span>
                    <strong className="text-amber-700 dark:text-amber-400">
                      {formatCurrencyL(createTotals.balance)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] font-bold">
                      CUOTA {getFrequencyLabel(frequency).toUpperCase()}
                    </span>
                    <strong className="text-violet-700 dark:text-violet-400">
                      {createTotals.count}x {formatCurrencyL(createTotals.quota)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] font-bold">FECHA LÍMITE</span>
                    <strong className="text-rose-700 dark:text-rose-400">
                      {formatShortDate(createTotals.dueDate)}
                    </strong>
                  </div>
                </div>

                <input
                  type="text"
                  value={layawayNotes}
                  onChange={(e) => setLayawayNotes(e.target.value)}
                  placeholder="Observaciones adicionales del apartado (opcional)..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />

                {/* Mandatory Non-Refundable Clause Box */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedClause}
                    onChange={(e) => setAcceptedClause(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded text-rose-600 shrink-0"
                  />
                  <span className="text-xs font-bold text-rose-900 dark:text-rose-200 leading-snug">
                    <ShieldAlert className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    Confirmo que el cliente fue informado y acepta la Cláusula Cuarta: el artículo se entrega solo al completar el 100% del pago y{' '}
                    <span className="underline">
                      TODO dinero abonado en las cuotas estipuladas NO ES REEMBOLSABLE ni se devuelve bajo ninguna circunstancia.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCreateLayaway}
                className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center gap-1.5"
              >
                <BookmarkCheck className="w-4 h-4" />
                {isSaving ? 'Guardando...' : 'Crear Apartado y Generar Contrato'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: REGISTRAR ABONO ==================== */}
      {paymentTarget && (
        <div className="fixed inset-0 z-[9995] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 bg-emerald-700 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">Registrar Abono — {paymentTarget.layawayNumber}</h3>
                <p className="text-[11px] text-emerald-100">{paymentTarget.customerName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="p-1 rounded-lg hover:bg-emerald-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-500">Saldo pendiente actual:</span>
                <strong className="text-base text-amber-700 dark:text-amber-400">
                  {formatCurrencyL(paymentTarget.balanceDue)}
                </strong>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPayAmountInput(
                      Math.min(paymentTarget.balanceDue, paymentTarget.installmentAmount).toFixed(2)
                    )
                  }
                  className="flex-1 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold cursor-pointer"
                >
                  1 Cuota ({formatCurrencyL(Math.min(paymentTarget.balanceDue, paymentTarget.installmentAmount))})
                </button>
                <button
                  type="button"
                  onClick={() => setPayAmountInput(paymentTarget.balanceDue.toFixed(2))}
                  className="flex-1 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                >
                  Saldar Total
                </button>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">
                  Monto del abono (L)
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full px-3 py-2 text-base font-black rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">
                  Método de pago
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as 'cash' | 'transfer' | 'card')}
                  className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="cash">Efectivo</option>
                  <option value="transfer">Transferencia</option>
                  <option value="card">Tarjeta</option>
                </select>
              </div>

              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Nota u observación (opcional)"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />

              <p className="text-[10.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                Recuerda al cliente: todo abono ingresado no es reembolsable según la Cláusula Cuarta.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleRecordPayment}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                >
                  {isSaving ? 'Guardando...' : 'Guardar Abono y Ticket'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONTRATO LEGAL & FIRMAS ==================== */}
      {contractTarget && (
        <div className="fixed inset-0 z-[9995] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-4xl max-h-[94vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  Contrato Legal de Apartado — {contractTarget.layawayNumber}
                </h3>
                <p className="text-[11px] text-slate-300">
                  {LAYAWAY_LEGAL_CLAUSES.length} cláusulas redactadas formalmente • Cláusula Cuarta de No Devolución incluida
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContractTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSigningRole('customer')}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-violet-50 border border-slate-300 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5 text-violet-600" />
                {contractTarget.contract?.customerSignatureDataUrl
                  ? 'Refirmar Cliente'
                  : 'Firmar Cliente'}
              </button>
              <button
                type="button"
                onClick={() => setSigningRole('store')}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-slate-300 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5 text-emerald-600" />
                {contractTarget.contract?.storeSignatureDataUrl
                  ? 'Refirmar Comercio'
                  : 'Firmar Comercio'}
              </button>

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() =>
                    printHtmlDocument(
                      buildLayawayContractHtml(contractTarget, storeSettings),
                      `Contrato Apartado ${contractTarget.layawayNumber}`,
                      'letter',
                      storeSettings
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir Contrato
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadLayawayContractPdf(contractTarget, storeSettings);
                    showToast('PDF del contrato descargado.', 'success');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTicketModalData({
                      layaway: contractTarget,
                      payment: contractTarget.payments[contractTarget.payments.length - 1],
                    })
                  }
                  className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Ticket
                </button>
                <a
                  href={buildLayawayWhatsAppUrl(
                    contractTarget,
                    storeSettings,
                    contractTarget.payments[contractTarget.payments.length - 1]
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-200/80 p-3 sm:p-5">
              <div
                className="max-w-[780px] mx-auto bg-white shadow-lg rounded-lg overflow-hidden border border-slate-300"
                dangerouslySetInnerHTML={{ __html: contractPreviewHtml }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: TICKET TÉRMICO ==================== */}
      {ticketModalData && (
        <div className="fixed inset-0 z-[9998] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm font-black">
                Ticket Apartado {ticketModalData.layaway.layawayNumber}
              </h3>
              <button
                type="button"
                onClick={() => setTicketModalData(null)}
                className="p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setTicketFormat('80mm')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                    ticketFormat === '80mm'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-300 text-slate-700'
                  }`}
                >
                  80mm
                </button>
                <button
                  type="button"
                  onClick={() => setTicketFormat('58mm')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                    ticketFormat === '58mm'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-300 text-slate-700'
                  }`}
                >
                  58mm
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    printHtmlDocument(
                      buildLayawayTicketHtml(
                        ticketModalData.layaway,
                        storeSettings,
                        ticketModalData.payment,
                        ticketFormat
                      ),
                      `Ticket Apartado ${ticketModalData.layaway.layawayNumber}`,
                      ticketFormat,
                      storeSettings
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir
                </button>
                <a
                  href={buildLayawayWhatsAppUrl(
                    ticketModalData.layaway,
                    storeSettings,
                    ticketModalData.payment
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-200 p-4 flex justify-center">
              <div
                className={`bg-white p-3 shadow-md border border-slate-300 ${
                  ticketFormat === '58mm' ? 'w-[240px]' : 'w-[310px]'
                }`}
                dangerouslySetInnerHTML={{ __html: ticketPreviewHtml }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRMAR ENTREGA ==================== */}
      {deliverTarget && (
        <div className="fixed inset-0 z-[9995] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Confirmar Entrega del Artículo
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  El apartado <strong>{deliverTarget.layawayNumber}</strong> de{' '}
                  <strong>{deliverTarget.customerName}</strong> ya está pagado al 100% (
                  {formatCurrencyL(deliverTarget.amountPaid)}). Al confirmar, se marcará como{' '}
                  <strong>Entregado</strong> y se generará su comprobante final.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliverTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmDelivery}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
              >
                {isSaving ? 'Registrando...' : 'Sí, Entregar Artículo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CANCELAR APARTADO ==================== */}
      {cancelTarget && (
        <div className="fixed inset-0 z-[9995] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Cancelar Apartado {cancelTarget.layawayNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Conforme a la <strong>Cláusula Cuarta</strong>, los{' '}
                  <strong>{formatCurrencyL(cancelTarget.amountPaid)}</strong> abonados por{' '}
                  <strong>{cancelTarget.customerName}</strong> quedan en firme a favor del comercio (NO reembolsables).
                </p>
              </div>
            </div>

            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Motivo de cancelación"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />

            {cancelTarget.stockDeducted && !cancelTarget.stockRestored && (
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreStockOnCancel}
                  onChange={(e) => setRestoreStockOnCancel(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600"
                />
                Liberar y devolver el artículo al inventario disponible
              </label>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
              >
                {isSaving ? 'Cancelando...' : 'Confirmar Cancelación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: FIRMA DIGITAL ==================== */}
      {signingRole && contractTarget && (
        <LayawaySignaturePadModal
          title={signingRole === 'customer' ? 'Firma de EL CLIENTE' : 'Firma de EL ESTABLECIMIENTO'}
          signerName={
            signingRole === 'customer'
              ? contractTarget.customerName
              : storeSettings.storeName || 'Tienda'
          }
          initialDataUrl={
            signingRole === 'customer'
              ? contractTarget.contract?.customerSignatureDataUrl
              : contractTarget.contract?.storeSignatureDataUrl
          }
          onCancel={() => setSigningRole(null)}
          onSave={(url) => handleSaveSignature(signingRole, url)}
        />
      )}
    </div>
  );
};
